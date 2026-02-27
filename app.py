import os
import glob
from datetime import datetime, timedelta
from openpyxl import load_workbook
from flask import Flask, render_template, jsonify, request

app = Flask(__name__)

# ── Konfiguration ─────────────────────────────────────────

# Excel-Datei wird automatisch gesucht (erste .xlsx im Ordner)
# Oder hier einen festen Namen angeben:
EXCEL_DATEI = None  # z.B. "Belegungsliste.xlsx"

COLUMNS = [
    "Einheit",
    "Vermietung durch",
    "Phase",
    "Von",
    "Bis",
    "Miete p.M. (EUR)",
    "Mieter",
    "Mietzahlung",
    "Nächste Verfügbarkeit",
    "Kaution zahlbar bis",
]


def get_excel_path():
    """Findet die Excel-Datei im Projektordner."""
    base_dir = os.path.dirname(os.path.abspath(__file__))
    if EXCEL_DATEI:
        path = os.path.join(base_dir, EXCEL_DATEI)
        if os.path.exists(path):
            return path
        raise FileNotFoundError(f"Datei '{EXCEL_DATEI}' nicht gefunden.")

    # Automatisch erste .xlsx Datei suchen
    xlsx_files = glob.glob(os.path.join(base_dir, "*.xlsx"))
    if not xlsx_files:
        raise FileNotFoundError(
            "Keine .xlsx-Datei im Projektordner gefunden. "
            "Bitte die Google-Tabelle als Excel herunterladen und hier ablegen."
        )
    return xlsx_files[0]


def load_wb(read_only=True):
    """Lädt die Excel-Datei."""
    path = get_excel_path()
    return load_workbook(path, read_only=read_only, data_only=read_only)


def save_wb(wb):
    """Speichert die Excel-Datei."""
    path = get_excel_path()
    try:
        wb.save(path)
    except PermissionError:
        raise PermissionError(
            "Die Excel-Datei ist gesperrt. "
            "Bitte schließe die Datei in Excel und versuche es erneut."
        )


def cell_to_str(value):
    """Wandelt einen Zellenwert in einen String um."""
    if value is None:
        return ""
    if isinstance(value, datetime):
        return value.strftime("%d.%m.%Y")
    return str(value).strip()


def sheet_to_dicts(ws):
    """Liest ein Worksheet und gibt Header + Liste von Dicts zurück."""
    rows = list(ws.iter_rows(values_only=True))
    if not rows:
        return [], []
    header = [cell_to_str(c) for c in rows[0]]
    entries = []
    for i, row in enumerate(rows[1:], start=2):
        values = [cell_to_str(c) for c in row]
        # Leere Zeilen überspringen
        if not any(v for v in values):
            continue
        entry = {}
        for j, col in enumerate(header):
            entry[col] = values[j] if j < len(values) else ""
        entry["_row"] = i
        entries.append(entry)
    return header, entries


def parse_date(value):
    """Versucht verschiedene Datumsformate zu parsen."""
    if value is None:
        return None
    # Wenn bereits datetime, direkt zurückgeben
    if isinstance(value, datetime):
        return value
    text = str(value).strip()
    if not text or text == "-":
        return None
    for fmt in ("%d.%m.%Y", "%Y-%m-%d", "%d/%m/%Y", "%d.%m.%y"):
        try:
            return datetime.strptime(text, fmt)
        except ValueError:
            continue
    return None


def folgetag(datum):
    """Gibt den Folgetag zurück (Zimmer ist ab dem Tag nach Mietende frei)."""
    return datum + timedelta(days=1)


# ──────────────────────────── Seiten ────────────────────────────


@app.route("/")
def index():
    return render_template("index.html")


# ──────────────────────────── API ────────────────────────────


@app.route("/api/wohnungen")
def api_wohnungen():
    """Gibt alle Wohnungen mit Einheiten und Mieterdetails zurück."""
    try:
        wb = load_wb()
        result = []
        for name in wb.sheetnames:
            if name == "Original konsolidiert":
                continue
            ws = wb[name]
            _, entries = sheet_to_dicts(ws)

            # Pro Einheit die Einträge gruppieren
            einheiten_map = {}
            for e in entries:
                einheit = e.get("Einheit", "").strip()
                if not einheit:
                    continue
                if einheit not in einheiten_map:
                    einheiten_map[einheit] = {"aktuell": None, "zukuenftig": []}
                phase = e.get("Phase", "").strip().lower()
                if phase == "aktuell":
                    einheiten_map[einheit]["aktuell"] = e
                elif phase.startswith("zuk"):
                    einheiten_map[einheit]["zukuenftig"].append(e)
                elif phase == "frei":
                    einheiten_map[einheit]["aktuell"] = e
                elif phase == "dauerhaft":
                    einheiten_map[einheit]["aktuell"] = e

            NEBENRAUM_KEYWORDS = ("keller", "schuppen", "lager", "garage", "abstellraum", "stellplatz")

            einheiten_list = []
            counts = {"aktuell": 0, "zukuenftig": 0, "frei": 0}
            for einheit_name, daten in einheiten_map.items():
                akt = daten["aktuell"]
                zuk_list = daten["zukuenftig"]
                phase_raw = (akt or {}).get("Phase", "").strip().lower()

                if phase_raw == "frei":
                    status = "frei"
                    counts["frei"] += 1
                elif akt:
                    status = "belegt"
                    counts["aktuell"] += 1
                else:
                    status = "frei"
                    counts["frei"] += 1

                counts["zukuenftig"] += len(zuk_list)

                # Nächste Verfügbarkeit = 1. des Folgemonats nach Bis-Datum
                # des letzten zukünftigen Mieters (chronologisch spätestes)
                nv = ""
                if zuk_list:
                    latest_bis = None
                    for zuk in zuk_list:
                        bis_str = zuk.get("Bis", "").strip()
                        if bis_str:
                            bis_dt = parse_date(bis_str)
                            if bis_dt and (
                                latest_bis is None or bis_dt > latest_bis
                            ):
                                latest_bis = bis_dt
                    if latest_bis:
                        nv = folgetag(latest_bis).strftime("%d.%m.%Y")
                if not nv:
                    # "Nächste Verfügbarkeit" direkt übernehmen (bereits korrektes Datum)
                    nv_direkt = (akt or {}).get("Nächste Verfügbarkeit", "").strip()
                    if nv_direkt and nv_direkt != "-":
                        nv = nv_direkt
                    else:
                        # Nur bei "Bis" den Folgetag berechnen
                        bis_fallback = (akt or {}).get("Bis", "").strip()
                        if bis_fallback:
                            bis_dt = parse_date(bis_fallback)
                            if bis_dt:
                                nv = folgetag(bis_dt).strftime("%d.%m.%Y")
                            else:
                                nv = bis_fallback

                ist_nebenraum = any(
                    kw in einheit_name.lower() for kw in NEBENRAUM_KEYWORDS
                )
                einheiten_list.append({
                    "name": einheit_name,
                    "typ": "nebenraum" if ist_nebenraum else "zimmer",
                    "status": status,
                    "aktuell": {
                        "mieter": (akt or {}).get("Mieter", ""),
                        "von": (akt or {}).get("Von", ""),
                        "bis": (akt or {}).get("Bis", ""),
                        "miete": (akt or {}).get("Miete p.M. (EUR)", ""),
                        "mietzahlung": (akt or {}).get("Mietzahlung", ""),
                        "phase": (akt or {}).get("Phase", ""),
                        "_row": (akt or {}).get("_row"),
                        "_data": akt,
                    } if akt else None,
                    "zukuenftig": [{
                        "mieter": zuk.get("Mieter", ""),
                        "von": zuk.get("Von", ""),
                        "bis": zuk.get("Bis", ""),
                        "miete": zuk.get("Miete p.M. (EUR)", ""),
                        "mietzahlung": zuk.get("Mietzahlung", ""),
                        "_row": zuk.get("_row"),
                        "_data": zuk,
                    } for zuk in zuk_list],
                    "naechste_verfuegbarkeit": nv,
                })

            result.append({
                "name": name,
                "einheiten": einheiten_list,
                "counts": counts,
                "gesamt": len(einheiten_list),
            })
        wb.close()
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/wohnung/<name>")
def api_wohnung(name):
    """Gibt alle Einträge eines Reiters zurück."""
    try:
        wb = load_wb()
        if name not in wb.sheetnames:
            wb.close()
            return jsonify({"error": f"Reiter '{name}' nicht gefunden"}), 404
        ws = wb[name]
        _, entries = sheet_to_dicts(ws)
        wb.close()
        return jsonify({"wohnung": name, "eintraege": entries})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/suche")
def api_suche():
    """Sucht nach einem Begriff über alle Reiter hinweg."""
    query = request.args.get("q", "").strip().lower()
    if not query:
        return jsonify({"error": "Suchbegriff fehlt (Parameter ?q=...)"}), 400

    try:
        wb = load_wb()
        treffer = []
        for name in wb.sheetnames:
            ws = wb[name]
            _, entries = sheet_to_dicts(ws)
            for entry in entries:
                if any(query in str(v).lower() for v in entry.values()):
                    entry["_wohnung"] = name
                    treffer.append(entry)
        wb.close()
        return jsonify({"query": query, "treffer": treffer})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/verfuegbar")
def api_verfuegbar():
    """Gibt Einheiten zurück, die bis zu einem bestimmten Datum frei werden."""
    bis_datum = request.args.get("bis", "").strip()
    if not bis_datum:
        return jsonify({"error": "Datum fehlt (Parameter ?bis=YYYY-MM-DD)"}), 400

    try:
        bis_dt = datetime.strptime(bis_datum, "%Y-%m-%d")
    except ValueError:
        return jsonify({"error": "Ungültiges Datum. Format: YYYY-MM-DD"}), 400

    try:
        wb = load_wb()
        verfuegbar = []
        for name in wb.sheetnames:
            ws = wb[name]
            _, entries = sheet_to_dicts(ws)
            for entry in entries:
                bis_str = entry.get("Bis", "").strip()
                if not bis_str:
                    continue
                end_dt = parse_date(bis_str)
                if end_dt and end_dt <= bis_dt:
                    entry["_wohnung"] = name
                    verfuegbar.append(entry)
        wb.close()
        return jsonify({"bis": bis_datum, "verfuegbar": verfuegbar})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/eintrag", methods=["POST"])
def api_eintrag_neu():
    """Fügt einen neuen Eintrag (Zeile) in einen Reiter ein."""
    data = request.get_json()
    if not data:
        return jsonify({"error": "Keine Daten empfangen"}), 400

    wohnung = data.get("wohnung", "").strip()
    if not wohnung:
        return jsonify({"error": "Wohnung fehlt"}), 400

    try:
        wb = load_wb(read_only=False)
        if wohnung not in wb.sheetnames:
            wb.close()
            return jsonify({"error": f"Reiter '{wohnung}' nicht gefunden"}), 404

        ws = wb[wohnung]
        # Header lesen
        header = [cell_to_str(c.value) for c in ws[1]]
        new_row = [data.get(col, "") for col in header]

        # Einfügeposition bestimmen: nach der letzten Zeile derselben Einheit
        einheit = data.get("Einheit", "").strip()
        insert_pos = None
        if einheit and "Einheit" in header:
            einheit_col = header.index("Einheit") + 1
            for row_idx in range(2, ws.max_row + 1):
                cell_val = cell_to_str(ws.cell(row=row_idx, column=einheit_col).value)
                if cell_val == einheit:
                    insert_pos = row_idx + 1

        if insert_pos:
            ws.insert_rows(insert_pos)
            for col_idx, value in enumerate(new_row, start=1):
                ws.cell(row=insert_pos, column=col_idx, value=value)
        else:
            ws.append(new_row)

        save_wb(wb)
        wb.close()
        return jsonify({"success": True, "message": "Eintrag hinzugefügt"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/eintrag", methods=["PUT"])
def api_eintrag_bearbeiten():
    """Bearbeitet einen bestehenden Eintrag anhand der Zeilennummer."""
    data = request.get_json()
    if not data:
        return jsonify({"error": "Keine Daten empfangen"}), 400

    wohnung = data.get("wohnung", "").strip()
    row_num = data.get("_row")
    if not wohnung or not row_num:
        return jsonify({"error": "Wohnung und _row sind erforderlich"}), 400

    try:
        row_num = int(row_num)
        wb = load_wb(read_only=False)
        if wohnung not in wb.sheetnames:
            wb.close()
            return jsonify({"error": f"Reiter '{wohnung}' nicht gefunden"}), 404

        ws = wb[wohnung]
        header = [cell_to_str(c.value) for c in ws[1]]
        for col_idx, col_name in enumerate(header, start=1):
            if col_name in data:
                ws.cell(row=row_num, column=col_idx, value=data[col_name])
        save_wb(wb)
        wb.close()
        return jsonify({"success": True, "message": "Eintrag aktualisiert"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/eintrag", methods=["DELETE"])
def api_eintrag_loeschen():
    """Löscht einen Eintrag (Zeile) anhand der Zeilennummer."""
    data = request.get_json()
    if not data:
        return jsonify({"error": "Keine Daten empfangen"}), 400

    wohnung = data.get("wohnung", "").strip()
    row_num = data.get("_row")
    if not wohnung or not row_num:
        return jsonify({"error": "Wohnung und _row sind erforderlich"}), 400

    try:
        row_num = int(row_num)
        wb = load_wb(read_only=False)
        if wohnung not in wb.sheetnames:
            wb.close()
            return jsonify({"error": f"Reiter '{wohnung}' nicht gefunden"}), 404

        ws = wb[wohnung]
        ws.delete_rows(row_num)
        save_wb(wb)
        wb.close()
        return jsonify({"success": True, "message": "Eintrag gelöscht"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/bereinigen", methods=["POST"])
def api_bereinigen():
    """Löscht abgelaufene Mieteinträge und stuft zukünftige Mieter auf 'aktuell' hoch."""
    try:
        wb = load_wb(read_only=False)
        heute = datetime.now()
        geloescht = 0
        hochgestuft = 0

        for name in wb.sheetnames:
            if name == "Original konsolidiert":
                continue
            ws = wb[name]
            header = [cell_to_str(c.value) for c in ws[1]]

            if "Phase" not in header or "Bis" not in header:
                continue

            phase_col = header.index("Phase") + 1
            bis_col = header.index("Bis") + 1
            von_col = header.index("Von") + 1 if "Von" in header else None
            einheit_col = header.index("Einheit") + 1 if "Einheit" in header else None

            # Schritt 1: Zukünftige Mieter hochstufen, deren Von-Datum erreicht ist
            if von_col:
                for row_idx in range(2, ws.max_row + 1):
                    phase = cell_to_str(ws.cell(row=row_idx, column=phase_col).value)
                    phase_lower = phase.strip().lower()
                    von_value = ws.cell(row=row_idx, column=von_col).value

                    if phase_lower.startswith("zuk"):
                        von_date = parse_date(von_value)
                        if von_date and von_date <= heute:
                            ws.cell(row=row_idx, column=phase_col, value="aktuell")
                            hochgestuft += 1

            # Schritt 2: Abgelaufene Einträge löschen
            rows_to_delete = []
            for row_idx in range(2, ws.max_row + 1):
                phase = cell_to_str(ws.cell(row=row_idx, column=phase_col).value)
                phase_lower = phase.strip().lower()
                bis_value = ws.cell(row=row_idx, column=bis_col).value

                if phase_lower in ("aktuell", "frei"):
                    bis_date = parse_date(bis_value)
                    if bis_date and bis_date < heute:
                        rows_to_delete.append(row_idx)

            for row_idx in reversed(rows_to_delete):
                ws.delete_rows(row_idx)
                geloescht += 1

        save_wb(wb)
        wb.close()
        return jsonify({
            "success": True,
            "message": f"{geloescht} abgelaufene(r) Eintrag/Einträge gelöscht, {hochgestuft} hochgestuft",
            "geloescht": geloescht,
            "hochgestuft": hochgestuft,
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500


if __name__ == "__main__":
    app.run(debug=True, port=5000)
