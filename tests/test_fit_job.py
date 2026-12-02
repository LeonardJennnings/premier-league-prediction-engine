from pathlib import Path

import pandas as pd
import pytest

from src.jobs.fit import fit_and_save, load_training_matches, main
from src.models.artefacts import load_artefact
from src.store.predictions import connect


def _tiny_matches() -> pd.DataFrame:
    teams = ["Arsenal", "Chelsea", "Liverpool", "Man City"]
    rows = []
    start = pd.Timestamp("2024-01-01")
    for i in range(40):
        home = teams[i % 4]
        away = teams[(i + 1) % 4]
        rows.append(
            {
                "date": start + pd.Timedelta(days=i),
                "home_team": home,
                "away_team": away,
                "home_goals": i % 3,
                "away_goals": (i + 1) % 3,
                "result": "H" if i % 3 > (i + 1) % 3 else ("A" if i % 3 < (i + 1) % 3 else "D"),
            }
        )
    return pd.DataFrame(rows)


def _patch_paths(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setattr("src.jobs.fit.MODELS_DIR", tmp_path / "models")
    monkeypatch.setattr("src.jobs.fit.PREDICTIONS_DB", tmp_path / "predictions.sqlite")


def test_fit_and_save_writes_artefact(tmp_path: Path, monkeypatch):
    _patch_paths(monkeypatch, tmp_path)
    version, path = fit_and_save(_tiny_matches(), as_of=pd.Timestamp("2024-02-20"))
    assert path.exists()
    assert version.startswith("dc-")


def test_fit_and_save_registers_model_artefact(tmp_path: Path, monkeypatch):
    _patch_paths(monkeypatch, tmp_path)
    version, path = fit_and_save(_tiny_matches(), as_of=pd.Timestamp("2024-02-20"))
    conn = connect(tmp_path / "predictions.sqlite")
    row = conn.execute(
        "SELECT * FROM model_artefacts WHERE model_version = ?",
        (version,),
    ).fetchone()
    conn.close()
    assert row is not None
    assert row["as_of_date"] == "2024-02-20"
    assert Path(row["artefact_path"]) == path
    _, temperature, hyperparams = load_artefact(version, models_dir=tmp_path / "models")
    assert temperature == pytest.approx(1.0)
    assert hyperparams["temperature"] == pytest.approx(1.0)


def test_skips_temperature_when_prior_rows_are_short(tmp_path: Path, monkeypatch):
    """Last N matches are a holdout only when at least N strictly earlier rows exist."""
    _patch_paths(monkeypatch, tmp_path)
    monkeypatch.setattr("src.jobs.fit.CALIBRATION_MIN_ROWS", 30)

    def boom(*args, **kwargs):
        raise AssertionError("fit_temperature should not run without enough prior rows")

    monkeypatch.setattr("src.jobs.fit.fit_temperature", boom)
    version, _ = fit_and_save(_tiny_matches(), as_of=pd.Timestamp("2024-02-20"))
    _, temperature, _ = load_artefact(version, models_dir=tmp_path / "models")
    assert temperature == pytest.approx(1.0)


def test_holdout_temperature_is_stored(tmp_path: Path, monkeypatch):
    _patch_paths(monkeypatch, tmp_path)
    monkeypatch.setattr("src.jobs.fit.CALIBRATION_MIN_ROWS", 10)
    seen = {}

    def fake_fit(y_true, P):
        seen["n"] = len(list(y_true))
        seen["rows"] = len(P)
        return 1.37

    monkeypatch.setattr("src.jobs.fit.fit_temperature", fake_fit)
    version, _ = fit_and_save(_tiny_matches(), as_of=pd.Timestamp("2024-02-20"))
    _, temperature, hyperparams = load_artefact(version, models_dir=tmp_path / "models")
    assert seen["n"] == 10
    assert seen["rows"] == 10
    assert temperature == pytest.approx(1.37)
    assert hyperparams["temperature"] == pytest.approx(1.37)


def test_load_training_matches_prefers_processed_csv(tmp_path: Path, monkeypatch):
    csv_path = tmp_path / "matches.csv"
    _tiny_matches().to_csv(csv_path, index=False)
    monkeypatch.setattr("src.jobs.fit.DATA_PROCESSED", tmp_path)

    def boom(*args, **kwargs):
        raise AssertionError("processed CSV should win over a rebuild")

    def boom_download(*args, **kwargs):
        raise AssertionError("download should not run when the processed CSV exists")

    monkeypatch.setattr("src.clean.build_matches_table", boom)
    monkeypatch.setattr("src.download.download_all", boom_download)
    frame = load_training_matches()
    assert len(frame) == 40
    assert set(frame["home_team"]) == {"Arsenal", "Chelsea", "Liverpool", "Man City"}


def test_load_training_matches_downloads_when_processed_csv_is_missing(tmp_path: Path, monkeypatch):
    monkeypatch.setattr("src.jobs.fit.DATA_PROCESSED", tmp_path / "absent")
    called = {}

    def fake_download(season_codes=None, force=False):
        called["download"] = True
        return []

    monkeypatch.setattr("src.download.download_all", fake_download)
    monkeypatch.setattr("src.clean.build_matches_table", lambda: _tiny_matches())
    monkeypatch.setattr("src.features.add_features", lambda frame: frame)
    got = load_training_matches()
    assert called["download"] is True
    assert len(got) == 40


def test_load_training_matches_downloads_before_opening_absent_season(
    tmp_path: Path, monkeypatch
):
    """Absent matches.csv and E0_2223.csv: download_all runs before that file is opened."""
    processed = tmp_path / "data" / "processed"
    raw = tmp_path / "data" / "raw"
    processed.mkdir(parents=True)
    raw.mkdir(parents=True)
    matches_csv = processed / "matches.csv"
    season_file = raw / "E0_2223.csv"
    assert not matches_csv.is_file()
    assert not season_file.is_file()

    monkeypatch.setattr("src.jobs.fit.DATA_PROCESSED", processed)
    monkeypatch.setattr("src.config.DATA_RAW", raw)
    order: list[str] = []

    def reject_network(*args, **kwargs):
        raise AssertionError("load_training_matches must not use the network")

    def fake_download_all(season_codes=None, force: bool = False):
        from src.config import raw_path

        path = raw_path("2223")
        assert path == season_file
        assert not path.is_file()
        order.append("download_all")
        path.write_bytes(b"season\n")
        return [path]

    def fake_build_matches_table(season_codes=None):
        from src.config import raw_path

        path = raw_path("2223")
        assert path == season_file
        try:
            with path.open("rb") as handle:
                handle.read()
        except FileNotFoundError as exc:
            raise AssertionError(
                "build_matches_table opened E0_2223.csv before download_all()"
            ) from exc
        order.append("build_matches_table")
        return _tiny_matches().assign(season_code="2223")

    monkeypatch.setattr("src.download.download_all", fake_download_all)
    monkeypatch.setattr("src.clean.build_matches_table", fake_build_matches_table)
    monkeypatch.setattr("requests.get", reject_network)

    frame = load_training_matches()
    assert order == ["download_all", "build_matches_table"]
    assert len(frame) == 40
    assert "match_id" in frame.columns


def test_main_logs_version_path(tmp_path: Path, monkeypatch, caplog):
    csv_path = tmp_path / "matches.csv"
    _tiny_matches().to_csv(csv_path, index=False)
    monkeypatch.setattr("src.jobs.fit.DATA_PROCESSED", tmp_path)
    artefact = tmp_path / "models" / "dc-test"
    monkeypatch.setattr(
        "src.jobs.fit.fit_and_save",
        lambda matches, as_of=None, models_dir=None, db_path=None: ("dc-test", artefact),
    )
    with caplog.at_level("INFO", logger="src.jobs.fit"):
        main()
    assert "dc-test" in caplog.text
    assert str(artefact) in caplog.text
