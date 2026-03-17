// ══════════════════════════════════════════════════════════
//  Mieterübersicht – Frontend-Logik
// ══════════════════════════════════════════════════════════

const mainContent = document.getElementById("main-content");

// Globale Daten für Filter/Sort/Export
let globalWohnungen = [];
let currentFilter = "alle";
let currentSort = "standard";

// Spalten-Definitionen (für Tabellenansichten)
const COLUMNS = [
    "Einheit", "Vermietung durch", "Phase", "Von", "Bis",
    "Miete p.M. (EUR)", "Mieter", "Mietzahlung",
    "Nächste Verfügbarkeit", "Kaution zahlbar bis"
];

// Spalten-Mapping für Formular
const FIELD_MAP = {
    "Einheit": "form_einheit",
    "Vermietung durch": "form_vermietung",
    "Phase": "form_phase",
    "Von": "form_von",
    "Bis": "form_bis",
    "Miete p.M. (EUR)": "form_miete",
    "Mieter": "form_mieter",
    "Mietzahlung": "form_mietzahlung",
    "Nächste Verfügbarkeit": "form_verfuegbarkeit",
    "Kaution zahlbar bis": "form_kaution"
};

// ══════════════════════════════════════════════════════════
//  Dark Mode
// ══════════════════════════════════════════════════════════

function initDarkMode() {
    const saved = localStorage.getItem("darkMode");
    if (saved === "1") {
        document.documentElement.setAttribute("data-theme", "dark");
        updateDarkModeIcon(true);
    }
}

function toggleDarkMode() {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    if (isDark) {
        document.documentElement.removeAttribute("data-theme");
        localStorage.setItem("darkMode", "0");
        updateDarkModeIcon(false);
    } else {
        document.documentElement.setAttribute("data-theme", "dark");
        localStorage.setItem("darkMode", "1");
        updateDarkModeIcon(true);
    }
}

function updateDarkModeIcon(isDark) {
    const icon = document.getElementById("darkModeIcon");
    if (icon) {
        icon.className = isDark ? "bi bi-sun-fill" : "bi bi-moon-fill";
    }
}

// Initialize dark mode immediately
initDarkMode();

// ── Hilfsfunktionen ──────────────────────────────────────

function showToast(title, message, success = true) {
    const toast = document.getElementById("toast");
    document.getElementById("toast-title").textContent = title;
    document.getElementById("toast-body").textContent = message;
    toast.className = "toast";
    toast.classList.add(success ? "border-success" : "border-danger");
    const bsToast = new bootstrap.Toast(toast, { delay: 3000 });
    bsToast.show();
}

function showSpinner(text = "Laden...") {
    mainContent.innerHTML = `
        <div class="text-center py-5">
            <div class="spinner-border text-primary" role="status">
                <span class="visually-hidden">Laden...</span>
            </div>
            <p class="mt-2 text-muted">${text}</p>
        </div>`;
}

function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
}

async function apiFetch(url, options = {}) {
    try {
        const response = await fetch(url, options);
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.error || `HTTP-Fehler ${response.status}`);
        }
        return data;
    } catch (err) {
        showToast("Fehler", err.message, false);
        throw err;
    }
}

function statusBadge(status) {
    if (status === "belegt") return '<span class="badge bg-success">Belegt</span>';
    if (status === "frei") return '<span class="badge bg-primary">Frei</span>';
    return '<span class="badge bg-secondary">—</span>';
}

function parseDatum(str) {
    if (!str) return null;
    // DD.MM.YYYY
    const parts = str.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
    if (parts) return new Date(+parts[3], +parts[2] - 1, +parts[1]);
    // YYYY-MM-DD
    const iso = str.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return new Date(+iso[1], +iso[2] - 1, +iso[3]);
    return null;
}

function freiAbDringlichkeit(datumStr) {
    const datum = parseDatum(datumStr);
    if (!datum) return "neutral";
    const heute = new Date();
    const diffMs = datum - heute;
    const diffMonate = diffMs / (1000 * 60 * 60 * 24 * 30.44);
    if (diffMonate <= 3) return "dringend";
    if (diffMonate <= 5) return "bald";
    return "entspannt";
}

function parseDeutschesDatum(str) {
    if (!str) return null;
    const MONATE = {januar:0,februar:1,'märz':2,april:3,mai:4,juni:5,juli:6,august:7,september:8,oktober:9,november:10,dezember:11};
    const keys = Object.keys(MONATE).join("|");
    const m = str.toLowerCase().match(new RegExp(`(\\d{1,2})\\.?\\s*(${keys})`));
    if (!m) return null;
    const day = parseInt(m[1]);
    const month = MONATE[m[2]];
    const heute0 = new Date(); heute0.setHours(0,0,0,0);
    let datum = new Date(heute0.getFullYear(), month, day);
    if (datum < heute0 && (heute0 - datum) > 30 * 86400000) {
        datum = new Date(heute0.getFullYear() + 1, month, day);
    }
    return datum;
}

function naechsteMieteDatumHtml(datumStr, kompakt = false) {
    if (!datumStr) return "";
    const isoMatch = datumStr.match(/(\d{4})-(\d{2})-(\d{2})/);
    let datum = isoMatch
        ? new Date(+isoMatch[1], +isoMatch[2] - 1, +isoMatch[3])
        : parseDatum(datumStr);
    if (!datum) return "";

    const heuteMitternacht = new Date();
    heuteMitternacht.setHours(0, 0, 0, 0);
    const diffTage = Math.round((datum - heuteMitternacht) / (1000 * 60 * 60 * 24));
    const datumFormatted = datum.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });

    let cssClass, icon;
    if (diffTage <= 0)      { cssClass = "dringend"; icon = "bi-exclamation-triangle-fill"; }
    else if (diffTage <= 5) { cssClass = "bald";     icon = "bi-calendar-event"; }
    else                    { cssClass = "normal";   icon = "bi-calendar-check"; }

    if (kompakt) {
        return `<div class="nebenraum-detail naechste-miete-kompakt naechste-miete-kompakt-${cssClass}"><i class="bi ${icon}"></i> Nächste Miete: ${datumFormatted}</div>`;
    }
    return `<div class="naechste-miete naechste-miete-${cssClass}"><i class="bi ${icon}"></i> Nächste Miete: ${datumFormatted}</div>`;
}

function naechsteMieteHtml(mietzahlungStr, kompakt = false) {
    if (!mietzahlungStr) return "";
    const match = mietzahlungStr.match(/(\d{1,2})/);
    if (!match) return "";
    const tag = parseInt(match[1]);
    if (tag < 1 || tag > 31) return "";

    const heute = new Date();
    const heuteMitternacht = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate());
    let datum = new Date(heute.getFullYear(), heute.getMonth(), tag);
    if (heute.getDate() > tag) {
        datum = new Date(heute.getFullYear(), heute.getMonth() + 1, tag);
    }

    const diffTage = Math.round((datum - heuteMitternacht) / (1000 * 60 * 60 * 24));
    const datumStr = datum.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });

    let cssClass, icon;
    if (diffTage <= 0) {
        cssClass = "dringend"; icon = "bi-exclamation-triangle-fill";
    } else if (diffTage <= 5) {
        cssClass = "bald"; icon = "bi-calendar-event";
    } else {
        cssClass = "normal"; icon = "bi-calendar-check";
    }

    if (kompakt) {
        return `<div class="nebenraum-detail naechste-miete-kompakt naechste-miete-kompakt-${cssClass}"><i class="bi ${icon}"></i> Nächste Miete: ${datumStr}</div>`;
    }
    return `<div class="naechste-miete naechste-miete-${cssClass}"><i class="bi ${icon}"></i> Nächste Miete: ${datumStr}</div>`;
}

function mieteGezahltHtml(wohnung, einheit, mietzahlungStr) {
    if (!mietzahlungStr) return "";
    const str = mietzahlungStr.toLowerCase();
    const isMonatlich = str.includes("monatlich");
    const tagMatch = mietzahlungStr.match(/\b(\d{1,2})\b/);
    const tagNum = tagMatch ? parseInt(tagMatch[1]) : null;
    const tag = (tagNum && tagNum >= 1 && tagNum <= 31) ? tagNum : (isMonatlich ? 1 : null);
    if (!tag) return "";

    const heute = new Date();
    const monatKey = `${heute.getFullYear()}-${String(heute.getMonth() + 1).padStart(2, '0')}`;
    const storageKey = `miete_gezahlt|${wohnung}|${einheit}|${monatKey}`;
    const gezahlt = localStorage.getItem(storageKey) === "1";

    const faelligDatum = new Date(heute.getFullYear(), heute.getMonth(), tag);
    const heuteMitternacht = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate());
    const faellig = heuteMitternacht >= faelligDatum;

    let cssClass, icon;
    if (gezahlt)       { cssClass = "bezahlt"; icon = "bi-check-square-fill"; }
    else if (faellig)  { cssClass = "faellig"; icon = "bi-exclamation-square"; }
    else               { cssClass = "offen";   icon = "bi-square"; }

    return `<div class="miete-gezahlt miete-gezahlt-${cssClass}"
                 data-storage-key="${escapeHtml(storageKey)}"
                 onclick="toggleMieteGezahlt(this)">
                <i class="bi ${icon}"></i> Miete gezahlt?
            </div>`;
}

function mieteGezahltDatumHtml(wohnung, einheit, datumStr) {
    if (!datumStr) return "";
    const isoMatch = datumStr.match(/(\d{4})-(\d{2})-(\d{2})/);
    let faelligDatum = isoMatch
        ? new Date(+isoMatch[1], +isoMatch[2] - 1, +isoMatch[3])
        : parseDatum(datumStr);
    if (!faelligDatum) return "";

    const heute = new Date();
    const monatKey = `${heute.getFullYear()}-${String(heute.getMonth() + 1).padStart(2, '0')}`;
    const storageKey = `miete_gezahlt|${wohnung}|${einheit}|${monatKey}`;
    const gezahlt = localStorage.getItem(storageKey) === "1";
    const heuteMitternacht = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate());
    faelligDatum.setHours(0, 0, 0, 0);
    const faellig = heuteMitternacht >= faelligDatum;

    let cssClass, icon;
    if (gezahlt)       { cssClass = "bezahlt"; icon = "bi-check-square-fill"; }
    else if (faellig)  { cssClass = "faellig"; icon = "bi-exclamation-square"; }
    else               { cssClass = "offen";   icon = "bi-square"; }

    return `<div class="nebenraum-detail miete-gezahlt-neben miete-gezahlt-neben-${cssClass}"
                 data-storage-key="${escapeHtml(storageKey)}"
                 onclick="event.stopPropagation(); toggleMieteGezahlt(this)">
                <i class="bi ${icon}"></i> Miete gezahlt?
            </div>`;
}

function mieteGezahltHalbjahrHtml(wohnung, einheit, mietzahlungStr = "") {
    const heute = new Date();
    const heute0 = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate());

    const spezifischesDatum = parseDeutschesDatum(mietzahlungStr);
    let faelligDatum, storageKey;

    if (spezifischesDatum) {
        faelligDatum = spezifischesDatum;
        const dk = `${faelligDatum.getFullYear()}-${String(faelligDatum.getMonth() + 1).padStart(2, '0')}`;
        storageKey = `miete_gezahlt|${wohnung}|${einheit}|${dk}`;
    } else {
        const halbjahr = heute.getMonth() < 6 ? "H1" : "H2";
        storageKey = `miete_gezahlt|${wohnung}|${einheit}|${heute.getFullYear()}-${halbjahr}`;
        faelligDatum = new Date(heute.getFullYear(), heute.getMonth() < 6 ? 0 : 6, 1);
    }

    const gezahlt = localStorage.getItem(storageKey) === "1";
    faelligDatum.setHours(0, 0, 0, 0);
    const faellig = heute0 >= faelligDatum;

    let cssClass, icon;
    if (gezahlt)       { cssClass = "bezahlt"; icon = "bi-check-square-fill"; }
    else if (faellig)  { cssClass = "faellig"; icon = "bi-exclamation-square"; }
    else               { cssClass = "offen";   icon = "bi-square"; }

    return `<div class="nebenraum-detail miete-gezahlt-neben miete-gezahlt-neben-${cssClass}"
                 data-storage-key="${escapeHtml(storageKey)}"
                 onclick="event.stopPropagation(); toggleMieteGezahlt(this)">
                <i class="bi ${icon}"></i> Miete gezahlt? (Halbjahr)
            </div>`;
}

// ══════════════════════════════════════════════════════════
//  Feature 2: Kaution-Tracking
// ══════════════════════════════════════════════════════════

function kautionCheckHtml(wohnung, einheit, kautionBisStr) {
    if (!kautionBisStr || kautionBisStr === "-") return "";
    const kautionDatum = parseDatum(kautionBisStr);
    const storageKey = `kaution_erhalten|${wohnung}|${einheit}`;
    const erhalten = localStorage.getItem(storageKey) === "1";

    const heute = new Date();
    heute.setHours(0, 0, 0, 0);

    let cssClass, icon;
    if (erhalten) {
        cssClass = "erhalten"; icon = "bi-check-square-fill";
    } else if (kautionDatum) {
        const diffTage = Math.round((kautionDatum - heute) / (1000 * 60 * 60 * 24));
        if (diffTage <= 0) {
            cssClass = "faellig"; icon = "bi-exclamation-square";
        } else if (diffTage <= 7) {
            cssClass = "bald"; icon = "bi-clock";
        } else {
            cssClass = "offen"; icon = "bi-square";
        }
    } else {
        cssClass = "offen"; icon = "bi-square";
    }

    return `<div class="kaution-check kaution-${cssClass}"
                 data-storage-key="${escapeHtml(storageKey)}"
                 onclick="toggleKaution(this)">
                <i class="bi ${icon}"></i> Kaution erhalten? (bis ${escapeHtml(kautionBisStr)})
            </div>`;
}

function kautionCheckNebenHtml(wohnung, einheit, kautionBisStr) {
    if (!kautionBisStr || kautionBisStr === "-") return "";
    const kautionDatum = parseDatum(kautionBisStr);
    const storageKey = `kaution_erhalten|${wohnung}|${einheit}`;
    const erhalten = localStorage.getItem(storageKey) === "1";

    const heute = new Date();
    heute.setHours(0, 0, 0, 0);

    let cssClass, icon;
    if (erhalten) {
        cssClass = "erhalten"; icon = "bi-check-square-fill";
    } else if (kautionDatum) {
        const diffTage = Math.round((kautionDatum - heute) / (1000 * 60 * 60 * 24));
        if (diffTage <= 0) {
            cssClass = "faellig"; icon = "bi-exclamation-square";
        } else if (diffTage <= 7) {
            cssClass = "bald"; icon = "bi-clock";
        } else {
            cssClass = "offen"; icon = "bi-square";
        }
    } else {
        cssClass = "offen"; icon = "bi-square";
    }

    return `<div class="nebenraum-detail kaution-neben-${cssClass}"
                 data-storage-key="${escapeHtml(storageKey)}"
                 onclick="event.stopPropagation(); toggleKaution(this)"
                 style="cursor:pointer">
                <i class="bi ${icon}"></i> Kaution erhalten? (bis ${escapeHtml(kautionBisStr)})
            </div>`;
}

function toggleKaution(el) {
    const storageKey = el.dataset.storageKey;
    const current = localStorage.getItem(storageKey) === "1";
    localStorage.setItem(storageKey, current ? "0" : "1");
    showDashboard();
}

// ══════════════════════════════════════════════════════════
//  Feature 5: Mietvertragsdauer-Anzeige
// ══════════════════════════════════════════════════════════

function vertragsdauerHtml(bisStr, phase) {
    if (!bisStr || !phase) return "";
    const phaseLower = phase.trim().toLowerCase();
    if (phaseLower === "dauerhaft" || phaseLower === "frei") return "";

    const bisDatum = parseDatum(bisStr);
    if (!bisDatum) return "";

    const heute = new Date();
    heute.setHours(0, 0, 0, 0);
    const diffMs = bisDatum - heute;
    if (diffMs < 0) return "";

    const diffTage = Math.round(diffMs / (1000 * 60 * 60 * 24));
    const diffMonate = Math.floor(diffTage / 30.44);

    let text, cssClass;
    if (diffMonate >= 1) {
        text = `noch ${diffMonate} Monat${diffMonate > 1 ? 'e' : ''}`;
    } else {
        text = `noch ${diffTage} Tag${diffTage !== 1 ? 'e' : ''}`;
    }

    if (diffTage < 30) {
        cssClass = "vertragsdauer-rot";
    } else if (diffTage < 90) {
        cssClass = "vertragsdauer-gelb";
    } else {
        cssClass = "vertragsdauer-gruen";
    }

    return `<span class="vertragsdauer ${cssClass}">${text}</span>`;
}

// ══════════════════════════════════════════════════════════
//  Feature 4: Leerstandstage-Anzeige
// ══════════════════════════════════════════════════════════

function leerstandHtml(einheit) {
    if (einheit.status !== "frei") return "";

    const heute = new Date();
    heute.setHours(0, 0, 0, 0);

    // Try to determine when unit became free
    // Use "Nächste Verfügbarkeit" as basis: the unit is free since that date (or "Bis" date of last tenant +1)
    let freiSeit = null;

    // If the current entry has a "Bis" date, the unit is free since Bis+1
    if (einheit.aktuell && einheit.aktuell.bis) {
        const bisDatum = parseDatum(einheit.aktuell.bis);
        if (bisDatum) {
            freiSeit = new Date(bisDatum);
            freiSeit.setDate(freiSeit.getDate() + 1);
        }
    }

    // If naechste_verfuegbarkeit is set, use it
    if (!freiSeit && einheit.naechste_verfuegbarkeit) {
        const nvDatum = parseDatum(einheit.naechste_verfuegbarkeit);
        if (nvDatum) {
            freiSeit = nvDatum;
        }
    }

    if (!freiSeit || freiSeit > heute) return "";

    const diffTage = Math.round((heute - freiSeit) / (1000 * 60 * 60 * 24));
    let cssClass;
    if (diffTage > 30) {
        cssClass = "leerstand-rot";
    } else if (diffTage > 14) {
        cssClass = "leerstand-gelb";
    } else {
        cssClass = "leerstand-gruen";
    }

    return `<div class="leerstand-info ${cssClass}">
                <i class="bi bi-hourglass-split"></i> Leerstand: ${diffTage} Tag${diffTage !== 1 ? 'e' : ''}
            </div>`;
}

// ══════════════════════════════════════════════════════════
//  Feature 7: Notizen-Feld pro Einheit
// ══════════════════════════════════════════════════════════

function notizIconHtml(wohnung, einheit) {
    const key = `notiz|${wohnung}|${einheit}`;
    const hasNote = !!localStorage.getItem(key);
    return `<i class="bi bi-sticky${hasNote ? '-fill' : ''} notiz-icon ${hasNote ? 'has-note' : ''}"
               onclick="event.stopPropagation(); toggleNotiz('${escapeHtml(key)}')"
               data-notiz-key="${escapeHtml(key)}"
               title="Notiz"></i>`;
}

function notizContainerHtml(wohnung, einheit) {
    const key = `notiz|${wohnung}|${einheit}`;
    const noteText = localStorage.getItem(key) || "";
    return `<div class="notiz-container" id="notiz-${CSS.escape(key)}">
                <textarea class="notiz-textarea" placeholder="Notiz eingeben..."
                          data-notiz-key="${escapeHtml(key)}"
                          onblur="saveNotiz(this)"
                          oninput="saveNotiz(this)">${escapeHtml(noteText)}</textarea>
            </div>`;
}

function notizNebenIconHtml(wohnung, einheit) {
    const key = `notiz|${wohnung}|${einheit}`;
    const hasNote = !!localStorage.getItem(key);
    return `<i class="bi bi-sticky${hasNote ? '-fill' : ''} nebenraum-notiz-icon ${hasNote ? 'has-note' : ''}"
               onclick="event.stopPropagation(); toggleNotiz('${escapeHtml(key)}')"
               data-notiz-key="${escapeHtml(key)}"
               title="Notiz"></i>`;
}

function notizNebenContainerHtml(wohnung, einheit) {
    const key = `notiz|${wohnung}|${einheit}`;
    const noteText = localStorage.getItem(key) || "";
    return `<div class="nebenraum-notiz-container" id="notiz-${CSS.escape(key)}">
                <textarea class="notiz-textarea" placeholder="Notiz eingeben..."
                          data-notiz-key="${escapeHtml(key)}"
                          onblur="saveNotiz(this)"
                          oninput="saveNotiz(this)"
                          style="font-size:0.75rem;min-height:40px">${escapeHtml(noteText)}</textarea>
            </div>`;
}

function toggleNotiz(key) {
    const container = document.getElementById(`notiz-${CSS.escape(key)}`);
    if (container) {
        container.classList.toggle("show");
        if (container.classList.contains("show")) {
            const ta = container.querySelector("textarea");
            if (ta) ta.focus();
        }
    }
}

function saveNotiz(textarea) {
    const key = textarea.dataset.notizKey;
    const value = textarea.value.trim();
    if (value) {
        localStorage.setItem(key, value);
    } else {
        localStorage.removeItem(key);
    }
    // Update icon state without full re-render
    const icons = document.querySelectorAll(`[data-notiz-key="${CSS.escape(key)}"]`);
    icons.forEach(icon => {
        if (icon.tagName === "I") {
            if (value) {
                icon.classList.add("has-note");
                icon.classList.remove("bi-sticky");
                icon.classList.add("bi-sticky-fill");
            } else {
                icon.classList.remove("has-note");
                icon.classList.remove("bi-sticky-fill");
                icon.classList.add("bi-sticky");
            }
        }
    });
}

// ══════════════════════════════════════════════════════════
//  Existing toggle functions
// ══════════════════════════════════════════════════════════

function mieterwechselBannerHtml(bisStr, einheitKey) {
    if (!bisStr) return "";
    const datum = parseDatum(bisStr);
    if (!datum) return "";
    const heute = new Date();
    if (datum.getFullYear() !== heute.getFullYear() || datum.getMonth() !== heute.getMonth()) return "";
    const datumFormatted = datum.toLocaleDateString("de-DE", { day: "2-digit", month: "long", year: "numeric" });
    const storageKey = `mieterwechsel_erledigt_${einheitKey}_${datum.getFullYear()}_${datum.getMonth()}`;
    const erledigt = localStorage.getItem(storageKey) === "1";
    const icon = erledigt ? "bi-check-square-fill" : "bi-square";
    const textClass = erledigt ? "text-decoration-line-through" : "";
    return `
        <div class="mieterwechsel-banner" onclick="toggleMieterwechselErledigt('${storageKey}')" style="cursor:pointer">
            <i class="bi bi-arrow-left-right"></i>
            <span class="${textClass}">Mieterwechsel — Mietzeit endet: <strong>${datumFormatted}</strong></span>
            <i class="bi ${icon} ms-auto"></i>
        </div>`;
}

function toggleMieterwechselErledigt(storageKey) {
    const current = localStorage.getItem(storageKey) === "1";
    localStorage.setItem(storageKey, current ? "0" : "1");
    showDashboard();
}

function toggleMieteGezahlt(el) {
    const storageKey = el.dataset.storageKey;
    const current = localStorage.getItem(storageKey) === "1";
    localStorage.setItem(storageKey, current ? "0" : "1");
    showDashboard();
}

function statusBorder(einheit) {
    if (einheit.status === "frei") return "border-start-frei";
    if (einheit.zukuenftig && einheit.zukuenftig.length > 0) return "border-start-zukuenftig";
    return "border-start-belegt";
}

// ══════════════════════════════════════════════════════════
//  Feature 3: Filter / Sortierung helpers
// ══════════════════════════════════════════════════════════

function isMieteOffen(wohnung, einheit) {
    // Check if current month's rent is unpaid and due
    const akt = einheit.aktuell;
    if (!akt || einheit.status !== "belegt") return false;
    const mietzahlungStr = akt.mietzahlung || "";
    if (!mietzahlungStr) return false;

    const str = mietzahlungStr.toLowerCase();
    const isMonatlich = str.includes("monatlich");
    const tagMatch = mietzahlungStr.match(/\b(\d{1,2})\b/);
    const tagNum = tagMatch ? parseInt(tagMatch[1]) : null;
    const tag = (tagNum && tagNum >= 1 && tagNum <= 31) ? tagNum : (isMonatlich ? 1 : null);
    if (!tag) return false;

    const heute = new Date();
    const monatKey = `${heute.getFullYear()}-${String(heute.getMonth() + 1).padStart(2, '0')}`;
    const storageKey = `miete_gezahlt|${wohnung}|${einheit.name}|${monatKey}`;
    const gezahlt = localStorage.getItem(storageKey) === "1";
    if (gezahlt) return false;

    const faelligDatum = new Date(heute.getFullYear(), heute.getMonth(), tag);
    const heuteMitternacht = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate());
    return heuteMitternacht >= faelligDatum;
}

function hasMieterwechsel(einheit) {
    const akt = einheit.aktuell;
    if (!akt || einheit.status !== "belegt") return false;
    const phaseLower = (akt.phase || "").trim().toLowerCase();
    if (phaseLower === "dauerhaft") return false;
    const bisStr = akt.bis;
    if (!bisStr) return false;
    const datum = parseDatum(bisStr);
    if (!datum) return false;
    const heute = new Date();
    return datum.getFullYear() === heute.getFullYear() && datum.getMonth() === heute.getMonth();
}

function parseEurBetrag(str) {
    if (!str) return 0;
    const cleaned = str.replace(/[^0-9.,]/g, '').replace(',', '.');
    return parseFloat(cleaned) || 0;
}

function filterEinheiten(einheiten, wohnungName) {
    if (currentFilter === "alle") return einheiten;
    if (currentFilter === "frei") return einheiten.filter(e => e.status === "frei");
    if (currentFilter === "offene_miete") return einheiten.filter(e => isMieteOffen(wohnungName, e));
    if (currentFilter === "mieterwechsel") return einheiten.filter(e => hasMieterwechsel(e));
    return einheiten;
}

function sortEinheiten(einheiten) {
    if (currentSort === "standard") return einheiten;
    const sorted = [...einheiten];
    if (currentSort === "frei_ab") {
        sorted.sort((a, b) => {
            const da = parseDatum(a.naechste_verfuegbarkeit);
            const db = parseDatum(b.naechste_verfuegbarkeit);
            if (!da && !db) return 0;
            if (!da) return 1;
            if (!db) return -1;
            return da - db;
        });
    } else if (currentSort === "miete") {
        sorted.sort((a, b) => {
            const ma = a.aktuell ? parseEurBetrag(a.aktuell.miete) : 0;
            const mb = b.aktuell ? parseEurBetrag(b.aktuell.miete) : 0;
            return mb - ma;
        });
    } else if (currentSort === "mieter") {
        sorted.sort((a, b) => {
            const na = (a.aktuell ? a.aktuell.mieter : "") || "";
            const nb = (b.aktuell ? b.aktuell.mieter : "") || "";
            return na.localeCompare(nb, "de");
        });
    }
    return sorted;
}

function setFilter(filter) {
    currentFilter = filter;
    renderDashboard();
}

function setSort(sort) {
    currentSort = sort;
    renderDashboard();
}

// ══════════════════════════════════════════════════════════
//  Feature 6: Export-Funktionen
// ══════════════════════════════════════════════════════════

function exportCSV() {
    if (!globalWohnungen || globalWohnungen.length === 0) {
        showToast("Export", "Keine Daten vorhanden", false);
        return;
    }

    const headers = ["Wohnung", "Einheit", "Mieter", "Von", "Bis", "Miete p.M. (EUR)"];
    const rows = [headers.join(";")];

    for (const w of globalWohnungen) {
        for (const e of w.einheiten) {
            if (e.aktuell && e.status === "belegt") {
                const akt = e.aktuell;
                rows.push([
                    `"${w.name}"`,
                    `"${e.name}"`,
                    `"${akt.mieter || ''}"`,
                    `"${akt.von || ''}"`,
                    `"${akt.bis || ''}"`,
                    `"${akt.miete || ''}"`
                ].join(";"));
            }
        }
    }

    const csvContent = "\uFEFF" + rows.join("\n"); // BOM for Excel
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Mieteruebersicht_${new Date().toISOString().slice(0,10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Export", "CSV-Datei wurde heruntergeladen");
}

function exportDruckansicht() {
    window.print();
}

// ══════════════════════════════════════════════════════════
//  Feature 1: Gesamteinnahmen berechnen
// ══════════════════════════════════════════════════════════

function berechneGesamtMiete(wohnungen) {
    let total = 0;
    for (const w of wohnungen) {
        for (const e of w.einheiten) {
            if (e.aktuell && e.status === "belegt") {
                const phase = (e.aktuell.phase || "").trim().toLowerCase();
                if (phase === "aktuell" || phase === "dauerhaft") {
                    total += parseEurBetrag(e.aktuell.miete);
                }
            }
        }
    }
    return total;
}

function formatEuro(betrag) {
    return betrag.toLocaleString("de-DE", { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

// ── Dashboard ────────────────────────────────────────────

async function showDashboard() {
    showSpinner("Dashboard wird geladen...");
    try {
        globalWohnungen = await apiFetch("/api/wohnungen");
        renderDashboard();
    } catch (err) {
        mainContent.innerHTML = `
            <div class="alert alert-danger">
                <i class="bi bi-exclamation-triangle"></i>
                Fehler beim Laden des Dashboards: ${escapeHtml(err.message)}
            </div>`;
    }
}

function renderDashboard() {
    const wohnungen = globalWohnungen;

    let totalAktuell = 0, totalZukuenftig = 0, totalFrei = 0, totalGesamt = 0;
    for (const w of wohnungen) {
        totalAktuell += w.counts.aktuell;
        totalZukuenftig += w.counts.zukuenftig;
        totalFrei += w.counts.frei;
        totalGesamt += w.gesamt;
    }

    const totalMiete = berechneGesamtMiete(wohnungen);

    // Zusammenfassung oben (5 Karten)
    let html = `
        <div class="summary-row-5 mb-4">
            <div class="summary-col">
                <div class="summary-card summary-gesamt">
                    <div class="summary-number">${totalGesamt}</div>
                    <div class="summary-label">Einheiten gesamt</div>
                </div>
            </div>
            <div class="summary-col">
                <div class="summary-card summary-belegt">
                    <div class="summary-number">${totalAktuell}</div>
                    <div class="summary-label">Aktuell belegt</div>
                </div>
            </div>
            <div class="summary-col">
                <div class="summary-card summary-zukuenftig">
                    <div class="summary-number">${totalZukuenftig}</div>
                    <div class="summary-label">Zukünftig vermietet</div>
                </div>
            </div>
            <div class="summary-col">
                <div class="summary-card summary-frei">
                    <div class="summary-number">${totalFrei}</div>
                    <div class="summary-label">Frei</div>
                </div>
            </div>
            <div class="summary-col">
                <div class="summary-card summary-einnahmen">
                    <div class="summary-number">${formatEuro(totalMiete)} EUR</div>
                    <div class="summary-label">Monatliche Mieteinnahmen</div>
                </div>
            </div>
        </div>`;

    // Filter bar
    html += `
        <div class="dashboard-filter-bar">
            <div class="filter-group">
                <label><i class="bi bi-funnel"></i> Filter:</label>
                <button class="btn btn-sm btn-filter ${currentFilter === 'alle' ? 'btn-primary active' : 'btn-outline-primary'}" onclick="setFilter('alle')">Alle</button>
                <button class="btn btn-sm btn-filter ${currentFilter === 'frei' ? 'btn-primary active' : 'btn-outline-primary'}" onclick="setFilter('frei')">Nur freie</button>
                <button class="btn btn-sm btn-filter ${currentFilter === 'offene_miete' ? 'btn-danger active' : 'btn-outline-danger'}" onclick="setFilter('offene_miete')">Nur mit offener Miete</button>
                <button class="btn btn-sm btn-filter ${currentFilter === 'mieterwechsel' ? 'btn-warning active' : 'btn-outline-warning'}" onclick="setFilter('mieterwechsel')">Nur mit Mieterwechsel</button>
            </div>
            <div class="filter-group ms-auto">
                <label><i class="bi bi-sort-down"></i> Sortierung:</label>
                <select class="form-select sort-select" onchange="setSort(this.value)">
                    <option value="standard" ${currentSort === 'standard' ? 'selected' : ''}>Standard</option>
                    <option value="frei_ab" ${currentSort === 'frei_ab' ? 'selected' : ''}>Nach Frei-ab-Datum</option>
                    <option value="miete" ${currentSort === 'miete' ? 'selected' : ''}>Nach Miethöhe</option>
                    <option value="mieter" ${currentSort === 'mieter' ? 'selected' : ''}>Nach Mietername</option>
                </select>
            </div>
        </div>`;

    html += `
        <div class="d-flex justify-content-end mb-3">
            <button class="btn btn-sm btn-outline-danger" onclick="bereinigen()">
                <i class="bi bi-trash3"></i> Abgelaufene Mietverträge bereinigen
            </button>
        </div>`;

    // Pro Wohnung eine Sektion
    for (const w of wohnungen) {
        let zimmer = w.einheiten.filter(e => e.typ === "zimmer");
        let nebenraeume = w.einheiten.filter(e => e.typ === "nebenraum");

        // Apply filter
        zimmer = filterEinheiten(zimmer, w.name);
        nebenraeume = filterEinheiten(nebenraeume, w.name);

        // Apply sort
        zimmer = sortEinheiten(zimmer);
        nebenraeume = sortEinheiten(nebenraeume);

        // Skip empty sections when filtering
        if (currentFilter !== "alle" && zimmer.length === 0 && nebenraeume.length === 0) continue;

        const allZimmer = w.einheiten.filter(e => e.typ === "zimmer");
        const allNeben = w.einheiten.filter(e => e.typ === "nebenraum");

        html += `
            <div class="wohnung-section mb-4">
                <div class="wohnung-header d-flex justify-content-between align-items-center">
                    <h5 class="mb-0">
                        <i class="bi bi-building"></i> ${escapeHtml(w.name)}
                        <small class="text-muted ms-2">${allZimmer.length} Zimmer${allNeben.length ? ', ' + allNeben.length + ' Nebenräume' : ''}</small>
                    </h5>
                    <div class="d-flex gap-2">
                        <button class="btn btn-sm btn-outline-primary"
                                onclick="showNeuFormFuer('${escapeHtml(w.name)}')">
                            <i class="bi bi-plus-circle"></i> Neu
                        </button>
                        <button class="btn btn-sm btn-outline-secondary"
                                onclick="showWohnung('${escapeHtml(w.name)}')">
                            <i class="bi bi-table"></i> Tabelle
                        </button>
                    </div>
                </div>
                <div class="row g-3 p-3">`;

        for (const e of zimmer) {
            const akt = e.aktuell;
            const zukList = e.zukuenftig || [];

            // Kaution info from _data
            const kautionBis = (akt && akt._data) ? (akt._data["Kaution zahlbar bis"] || "") : "";

            // Aktuelle Mieter-Info
            let aktBlock = "";
            if (akt && e.status === "belegt") {
                const phaseLower = (akt.phase || "").trim().toLowerCase();
                const isDauerhaft = phaseLower === "dauerhaft";
                const aktDataJson = JSON.stringify(akt._data).replace(/'/g, "&#39;").replace(/"/g, "&quot;");
                const vdHtml = vertragsdauerHtml(akt.bis, akt.phase);
                aktBlock = `
                    <div class="mieter-info mieter-aktuell">
                        <div class="d-flex justify-content-between align-items-start">
                            <div class="mieter-phase">
                                ${isDauerhaft ? '<i class="bi bi-arrow-repeat"></i> Dauerhaft' : '<i class="bi bi-person-fill"></i> Aktuell'}
                            </div>
                            <div class="card-actions">
                                <button class="btn btn-sm btn-outline-secondary btn-card-action"
                                        onclick="event.stopPropagation(); eintragBearbeiten('${escapeHtml(w.name)}', JSON.parse(this.dataset.entry))"
                                        data-entry="${aktDataJson}"
                                        title="Bearbeiten">
                                    <i class="bi bi-pencil"></i>
                                </button>
                                <button class="btn btn-sm btn-outline-danger btn-card-action"
                                        onclick="event.stopPropagation(); eintragLoeschen('${escapeHtml(w.name)}', ${akt._row})"
                                        title="Löschen">
                                    <i class="bi bi-trash"></i>
                                </button>
                            </div>
                        </div>
                        <div class="mieter-name">${escapeHtml(akt.mieter)}</div>
                        <div class="mieter-details">
                            ${akt.von && akt.bis && !isDauerhaft ? escapeHtml(akt.von) + " – " + escapeHtml(akt.bis) + vdHtml : ""}
                            ${isDauerhaft && akt.von ? "seit " + escapeHtml(akt.von) : ""}
                        </div>
                        ${akt.miete ? '<div class="mieter-miete">' + escapeHtml(akt.miete) + ' EUR/Monat' + (akt.mietzahlung ? ' <span class="mietzahlung-info">(' + escapeHtml(akt.mietzahlung) + ')</span>' : '') + '</div>' : ""}
                        ${naechsteMieteHtml(akt.mietzahlung)}
                        ${mieteGezahltHtml(w.name, e.name, akt.mietzahlung)}
                        ${kautionCheckHtml(w.name, e.name, kautionBis)}
                    </div>`;
            } else if (e.status === "frei") {
                const freiName = akt ? akt.mieter : "";
                const freiDataJson = akt ? JSON.stringify(akt._data).replace(/'/g, "&#39;").replace(/"/g, "&quot;") : "";
                aktBlock = `
                    <div class="mieter-info mieter-frei">
                        <div class="d-flex justify-content-between align-items-start">
                            <div class="mieter-phase"><i class="bi bi-door-open"></i> Frei</div>
                            ${akt ? `<div class="card-actions">
                                <button class="btn btn-sm btn-outline-secondary btn-card-action"
                                        onclick="event.stopPropagation(); eintragBearbeiten('${escapeHtml(w.name)}', JSON.parse(this.dataset.entry))"
                                        data-entry="${freiDataJson}"
                                        title="Bearbeiten">
                                    <i class="bi bi-pencil"></i>
                                </button>
                            </div>` : ""}
                        </div>
                        <div class="mieter-name ${freiName ? '' : 'text-muted'}">${freiName ? escapeHtml(freiName) : "Kein Mieter"}</div>
                    </div>`;
            }

            // Mieterwechsel-Banner
            let mieterwechselBanner = "";
            if (akt && e.status === "belegt") {
                const phaseLower = (akt.phase || "").trim().toLowerCase();
                if (phaseLower !== "dauerhaft") {
                    mieterwechselBanner = mieterwechselBannerHtml(akt.bis, `${w.name}_${e.name}`);
                }
            }

            // Leerstand
            const leerstandBlock = leerstandHtml(e);

            // Zukünftige Mieter
            let zukBlock = "";
            for (const zuk of zukList) {
                const zukDataJson = JSON.stringify(zuk._data).replace(/'/g, "&#39;").replace(/"/g, "&quot;");
                zukBlock += `
                    <div class="mieter-info mieter-zukuenftig">
                        <div class="d-flex justify-content-between align-items-start">
                            <div class="mieter-phase"><i class="bi bi-calendar-event"></i> Ab ${escapeHtml(zuk.von)}</div>
                            <div class="card-actions">
                                <button class="btn btn-sm btn-outline-secondary btn-card-action"
                                        onclick="event.stopPropagation(); eintragBearbeiten('${escapeHtml(w.name)}', JSON.parse(this.dataset.entry))"
                                        data-entry="${zukDataJson}"
                                        title="Bearbeiten">
                                    <i class="bi bi-pencil"></i>
                                </button>
                                <button class="btn btn-sm btn-outline-danger btn-card-action"
                                        onclick="event.stopPropagation(); eintragLoeschen('${escapeHtml(w.name)}', ${zuk._row})"
                                        title="Löschen">
                                    <i class="bi bi-trash"></i>
                                </button>
                            </div>
                        </div>
                        <div class="mieter-name">${escapeHtml(zuk.mieter)}</div>
                        <div class="mieter-details">${escapeHtml(zuk.von)} – ${escapeHtml(zuk.bis)}</div>
                        ${zuk.miete ? '<div class="mieter-miete">' + escapeHtml(zuk.miete) + ' EUR/Monat' + (zuk.mietzahlung ? ' <span class="mietzahlung-info">(' + escapeHtml(zuk.mietzahlung) + ')</span>' : '') + '</div>' : ""}
                    </div>`;
            }

            // Frei-ab Zeile
            let freiAbBlock = "";
            if (e.naechste_verfuegbarkeit) {
                const dring = freiAbDringlichkeit(e.naechste_verfuegbarkeit);
                freiAbBlock = `
                    <div class="frei-ab-info frei-ab-${dring}">
                        <i class="bi bi-key-fill"></i> Frei ab ${escapeHtml(e.naechste_verfuegbarkeit)}
                    </div>`;
            }

            // Zukünftigen Mieter Button
            const zukButton = `
                <div class="card-footer-action">
                    <button class="btn btn-sm btn-outline-warning w-100"
                            onclick="event.stopPropagation(); showZukuenftigFormFuer('${escapeHtml(w.name)}', '${escapeHtml(e.name)}')">
                        <i class="bi bi-person-plus"></i> Zukünftigen Mieter eintragen
                    </button>
                </div>`;

            html += `
                <div class="col-md-6 col-xl-4 einheit-card-wrapper"
                     data-status="${e.status}"
                     data-mieter="${escapeHtml((akt ? akt.mieter : '') || '')}"
                     data-miete="${akt ? parseEurBetrag(akt.miete) : 0}"
                     data-frei-ab="${e.naechste_verfuegbarkeit || ''}">
                    <div class="einheit-card ${statusBorder(e)}">
                        <div class="einheit-header">
                            <span class="einheit-name">
                                ${escapeHtml(e.name)}
                                ${notizIconHtml(w.name, e.name)}
                            </span>
                            ${statusBadge(e.status)}
                        </div>
                        ${aktBlock}
                        ${mieterwechselBanner}
                        ${leerstandBlock}
                        ${zukBlock}
                        ${!aktBlock && !zukBlock ? '<div class="text-muted small p-2">Keine Daten</div>' : ""}
                        ${freiAbBlock}
                        ${notizContainerHtml(w.name, e.name)}
                        ${zukButton}
                    </div>
                </div>`;
        }

        // Nebenräume
        if (nebenraeume.length > 0) {
            html += `
                </div>
                <div class="nebenraum-section">
                    <div class="nebenraum-header">
                        <i class="bi bi-box-seam"></i> Nebenräume
                    </div>
                    <div class="row g-2 p-3">`;

            for (const e of nebenraeume) {
                const akt = e.aktuell;
                const zukList = e.zukuenftig || [];
                const aktDataJson = akt ? JSON.stringify(akt._data).replace(/'/g, "&#39;").replace(/"/g, "&quot;") : "";
                const d = akt && akt._data ? akt._data : {};
                const kautionBis       = d["Kaution zahlbar bis"] || "";
                const mieteAlt         = d["Miete"] || "";
                const kuendigungBis    = d["Kündigung bis "] || d["Kündigung bis"] || "";
                const naechsteMieteBis = d["nächste Miete bis "] || d["nächste Miete bis"] || "";

                // Aktuelle Mieter-Details
                let nebenraumDetails = "";
                if (akt && akt.mieter) {
                    const mieteAnzeige = akt.miete || mieteAlt;
                    nebenraumDetails += `<div class="nebenraum-detail">${escapeHtml(akt.mieter)}${mieteAnzeige ? ' &middot; ' + escapeHtml(mieteAnzeige) : ''}</div>`;
                    if (akt.von || akt.bis) {
                        const nebenVdHtml = vertragsdauerHtml(akt.bis, akt.phase || "aktuell");
                        nebenraumDetails += `<div class="nebenraum-detail"><i class="bi bi-calendar3"></i> ${akt.von ? escapeHtml(akt.von) : '?'} – ${akt.bis ? escapeHtml(akt.bis) : '?'}${nebenVdHtml}</div>`;
                    }
                    if (akt.mietzahlung) {
                        nebenraumDetails += `<div class="nebenraum-detail"><i class="bi bi-credit-card"></i> ${escapeHtml(akt.mietzahlung)}</div>`;
                    }
                    if (kuendigungBis) {
                        nebenraumDetails += `<div class="nebenraum-detail"><i class="bi bi-calendar-x"></i> Kündigung bis ${escapeHtml(kuendigungBis)}</div>`;
                    }
                    if (naechsteMieteBis) {
                        nebenraumDetails += naechsteMieteDatumHtml(naechsteMieteBis, true);
                        nebenraumDetails += mieteGezahltDatumHtml(w.name, e.name, naechsteMieteBis);
                    } else {
                        const parsedDatum = parseDeutschesDatum(akt.mietzahlung);
                        if (parsedDatum) {
                            const iso = `${parsedDatum.getFullYear()}-${String(parsedDatum.getMonth() + 1).padStart(2, '0')}-${String(parsedDatum.getDate()).padStart(2, '0')}`;
                            nebenraumDetails += naechsteMieteDatumHtml(iso, true);
                        }
                        nebenraumDetails += mieteGezahltHalbjahrHtml(w.name, e.name, akt.mietzahlung);
                    }
                    if (kautionBis) {
                        nebenraumDetails += kautionCheckNebenHtml(w.name, e.name, kautionBis);
                    }
                } else {
                    nebenraumDetails = '<div class="nebenraum-detail text-muted">Nicht vermietet</div>';
                    // Leerstand for Nebenraum
                    const nebenLeerstand = leerstandHtml(e);
                    if (nebenLeerstand) {
                        nebenraumDetails += nebenLeerstand;
                    }
                }

                // Zukünftige Mieter für Nebenraum
                let zukNebenBlock = "";
                for (const zuk of zukList) {
                    const zukDataJson = JSON.stringify(zuk._data).replace(/'/g, "&#39;").replace(/"/g, "&quot;");
                    zukNebenBlock += `
                        <div class="nebenraum-zukuenftig">
                            <div class="d-flex justify-content-between align-items-center">
                                <span class="nebenraum-zuk-label"><i class="bi bi-calendar-event"></i> Ab ${escapeHtml(zuk.von)}</span>
                                <div class="card-actions">
                                    <button class="btn btn-sm btn-outline-secondary btn-card-action"
                                            onclick="event.stopPropagation(); eintragBearbeiten('${escapeHtml(w.name)}', JSON.parse(this.dataset.entry))"
                                            data-entry="${zukDataJson}"
                                            title="Bearbeiten">
                                        <i class="bi bi-pencil"></i>
                                    </button>
                                    <button class="btn btn-sm btn-outline-danger btn-card-action"
                                            onclick="event.stopPropagation(); eintragLoeschen('${escapeHtml(w.name)}', ${zuk._row})"
                                            title="Löschen">
                                        <i class="bi bi-trash"></i>
                                    </button>
                                </div>
                            </div>
                            <div class="nebenraum-detail">${escapeHtml(zuk.mieter)}${zuk.miete ? ' &middot; ' + escapeHtml(zuk.miete) + ' EUR' : ''}</div>
                        </div>`;
                }

                // Nächste Verfügbarkeit
                let nebenFreiAb = "";
                if (e.naechste_verfuegbarkeit) {
                    nebenFreiAb = `<div class="nebenraum-detail nebenraum-frei-ab"><i class="bi bi-key-fill"></i> Frei ab ${escapeHtml(e.naechste_verfuegbarkeit)}</div>`;
                }

                // Zukünftigen Mieter Button
                const zukNebenButton = `
                    <div class="card-footer-action">
                        <button class="btn btn-sm btn-outline-warning w-100"
                                onclick="event.stopPropagation(); showZukuenftigFormFuer('${escapeHtml(w.name)}', '${escapeHtml(e.name)}')">
                            <i class="bi bi-person-plus"></i> Zukünftiger Mieter
                        </button>
                    </div>`;

                html += `
                    <div class="col-md-6 col-xl-4">
                        <div class="nebenraum-card">
                            <div class="d-flex justify-content-between align-items-center">
                                <span class="nebenraum-name">
                                    ${escapeHtml(e.name)}
                                    ${notizNebenIconHtml(w.name, e.name)}
                                </span>
                                ${akt ? `<div class="card-actions">
                                    <button class="btn btn-sm btn-outline-secondary btn-card-action"
                                            onclick="event.stopPropagation(); eintragBearbeiten('${escapeHtml(w.name)}', JSON.parse(this.dataset.entry))"
                                            data-entry="${aktDataJson}"
                                            title="Bearbeiten">
                                        <i class="bi bi-pencil"></i>
                                    </button>
                                </div>` : ""}
                            </div>
                            ${nebenraumDetails}
                            ${zukNebenBlock}
                            ${nebenFreiAb}
                            ${notizNebenContainerHtml(w.name, e.name)}
                            ${zukNebenButton}
                        </div>
                    </div>`;
            }

            html += `</div>`;
        }

        html += `</div></div>`;
    }

    mainContent.innerHTML = html;
}

// ── Wohnungsansicht (Tabelle) ────────────────────────────

async function showWohnung(name) {
    showSpinner(`${name} wird geladen...`);
    try {
        const data = await apiFetch(`/api/wohnung/${encodeURIComponent(name)}`);
        const entries = data.eintraege;

        let usedColumns = COLUMNS;
        if (entries.length > 0) {
            const keys = Object.keys(entries[0]).filter(k => !k.startsWith("_"));
            if (keys.length > 0) usedColumns = keys;
        }

        let tableRows = "";
        for (const e of entries) {
            const cols = usedColumns.map(c => `<td>${escapeHtml(e[c] || "")}</td>`).join("");
            tableRows += `
                <tr>
                    ${cols}
                    <td class="text-nowrap">
                        <button class="btn btn-sm btn-outline-primary btn-aktion me-1"
                                onclick='eintragBearbeiten(${JSON.stringify(name)}, ${JSON.stringify(e)})'>
                            <i class="bi bi-pencil"></i>
                        </button>
                        <button class="btn btn-sm btn-outline-danger btn-aktion"
                                onclick='eintragLoeschen(${JSON.stringify(name)}, ${e._row})'>
                            <i class="bi bi-trash"></i>
                        </button>
                    </td>
                </tr>`;
        }

        const headerCols = usedColumns.map(c => `<th>${escapeHtml(c)}</th>`).join("");

        mainContent.innerHTML = `
            <nav class="breadcrumb-nav" aria-label="breadcrumb">
                <ol class="breadcrumb">
                    <li class="breadcrumb-item"><a href="#" onclick="showDashboard()">Dashboard</a></li>
                    <li class="breadcrumb-item active">${escapeHtml(name)}</li>
                </ol>
            </nav>
            <div class="d-flex justify-content-between align-items-center mb-3">
                <h4>${escapeHtml(name)}</h4>
                <button class="btn btn-primary" onclick="showNeuFormFuer('${escapeHtml(name)}')">
                    <i class="bi bi-plus-circle"></i> Neuer Eintrag
                </button>
            </div>
            <div class="table-container">
                <div class="table-responsive">
                    <table class="table table-hover mb-0">
                        <thead><tr>${headerCols}<th>Aktionen</th></tr></thead>
                        <tbody>${tableRows || '<tr><td colspan="' + (usedColumns.length + 1) + '" class="text-center text-muted py-4">Keine Einträge vorhanden</td></tr>'}</tbody>
                    </table>
                </div>
            </div>`;
    } catch (err) {
        mainContent.innerHTML = `
            <div class="alert alert-danger">
                <i class="bi bi-exclamation-triangle"></i>
                Fehler: ${escapeHtml(err.message)}
            </div>`;
    }
}

// ── Suche ────────────────────────────────────────────────

function sucheAbsenden(event) {
    event.preventDefault();
    const query = document.getElementById("suchfeld").value.trim();
    if (query) {
        sucheAusfuehren(query);
    }
}

async function sucheAusfuehren(query) {
    showSpinner("Suche läuft...");
    try {
        const data = await apiFetch(`/api/suche?q=${encodeURIComponent(query)}`);
        const treffer = data.treffer;

        let tableRows = "";
        for (const e of treffer) {
            const cols = COLUMNS.map(c => `<td>${escapeHtml(e[c] || "")}</td>`).join("");
            tableRows += `
                <tr>
                    <td><span class="badge bg-secondary">${escapeHtml(e._wohnung)}</span></td>
                    ${cols}
                    <td class="text-nowrap">
                        <button class="btn btn-sm btn-outline-primary btn-aktion me-1"
                                onclick='eintragBearbeiten(${JSON.stringify(e._wohnung)}, ${JSON.stringify(e)})'>
                            <i class="bi bi-pencil"></i>
                        </button>
                        <button class="btn btn-sm btn-outline-danger btn-aktion"
                                onclick='eintragLoeschen(${JSON.stringify(e._wohnung)}, ${e._row})'>
                            <i class="bi bi-trash"></i>
                        </button>
                    </td>
                </tr>`;
        }

        const headerCols = COLUMNS.map(c => `<th>${escapeHtml(c)}</th>`).join("");

        mainContent.innerHTML = `
            <nav class="breadcrumb-nav" aria-label="breadcrumb">
                <ol class="breadcrumb">
                    <li class="breadcrumb-item"><a href="#" onclick="showDashboard()">Dashboard</a></li>
                    <li class="breadcrumb-item active">Suche: "${escapeHtml(query)}"</li>
                </ol>
            </nav>
            <h4><i class="bi bi-search"></i> Suchergebnisse für "${escapeHtml(query)}"</h4>
            <p class="text-muted">${treffer.length} Treffer gefunden</p>
            <div class="table-container">
                <div class="table-responsive">
                    <table class="table table-hover mb-0">
                        <thead><tr><th>Wohnung</th>${headerCols}<th>Aktionen</th></tr></thead>
                        <tbody>${tableRows || '<tr><td colspan="12" class="text-center text-muted py-4">Keine Treffer</td></tr>'}</tbody>
                    </table>
                </div>
            </div>`;
    } catch (err) {
        mainContent.innerHTML = `
            <div class="alert alert-danger">
                <i class="bi bi-exclamation-triangle"></i>
                Fehler: ${escapeHtml(err.message)}
            </div>`;
    }
}

// ── Verfügbarkeit ────────────────────────────────────────

function showVerfuegbarkeit() {
    const future = new Date();
    future.setMonth(future.getMonth() + 3);
    const defaultDate = future.toISOString().split("T")[0];

    mainContent.innerHTML = `
        <nav class="breadcrumb-nav" aria-label="breadcrumb">
            <ol class="breadcrumb">
                <li class="breadcrumb-item"><a href="#" onclick="showDashboard()">Dashboard</a></li>
                <li class="breadcrumb-item active">Verfügbarkeit</li>
            </ol>
        </nav>
        <h4><i class="bi bi-calendar-check"></i> Bald verfügbare Einheiten</h4>
        <div class="filter-bar d-flex align-items-center gap-3">
            <label for="verfDatum" class="form-label mb-0">Frei werdend bis:</label>
            <input type="date" class="form-control" id="verfDatum" value="${defaultDate}" style="max-width: 220px;">
            <button class="btn btn-primary" onclick="verfuegbarkeitLaden()">
                <i class="bi bi-funnel"></i> Filtern
            </button>
        </div>
        <div id="verfResults"></div>`;

    verfuegbarkeitLaden();
}

async function verfuegbarkeitLaden() {
    const datum = document.getElementById("verfDatum").value;
    if (!datum) return;

    const container = document.getElementById("verfResults");
    container.innerHTML = `
        <div class="text-center py-4">
            <div class="spinner-border spinner-border-sm text-primary"></div> Laden...
        </div>`;

    try {
        const data = await apiFetch(`/api/verfuegbar?bis=${datum}`);
        const items = data.verfuegbar;

        if (items.length === 0) {
            container.innerHTML = `
                <div class="alert alert-info mt-3">
                    Keine Einheiten werden bis ${datum} frei.
                </div>`;
            return;
        }

        const headerCols = COLUMNS.map(c => `<th>${escapeHtml(c)}</th>`).join("");
        let tableRows = "";
        for (const e of items) {
            const cols = COLUMNS.map(c => `<td>${escapeHtml(e[c] || "")}</td>`).join("");
            tableRows += `
                <tr>
                    <td><span class="badge bg-secondary">${escapeHtml(e._wohnung)}</span></td>
                    ${cols}
                </tr>`;
        }

        container.innerHTML = `
            <p class="text-muted mt-3">${items.length} Einheit(en) werden bis ${datum} frei.</p>
            <div class="table-container">
                <div class="table-responsive">
                    <table class="table table-hover mb-0">
                        <thead><tr><th>Wohnung</th>${headerCols}</tr></thead>
                        <tbody>${tableRows}</tbody>
                    </table>
                </div>
            </div>`;
    } catch (err) {
        container.innerHTML = `
            <div class="alert alert-danger mt-3">Fehler: ${escapeHtml(err.message)}</div>`;
    }
}

// ── Neuen Eintrag ────────────────────────────────────────

async function showNeuForm() {
    openModal("Neuen Mieter eintragen", "neu", null, null);
}

async function showNeuFormFuer(wohnung) {
    openModal("Neuen Mieter eintragen", "neu", wohnung, null);
}

async function showZukuenftigFormFuer(wohnung, einheit) {
    openModal("Zukünftigen Mieter eintragen", "zukuenftig", wohnung, null, einheit);
}

// ── Bearbeiten ───────────────────────────────────────────

function eintragBearbeiten(wohnung, eintrag) {
    openModal("Eintrag bearbeiten", "bearbeiten", wohnung, eintrag);
}

// ── Modal öffnen ─────────────────────────────────────────

async function openModal(title, mode, wohnung, eintrag, einheit) {
    document.getElementById("eintragModalLabel").textContent = title;
    document.getElementById("form_mode").value = mode;
    document.getElementById("form_row").value = eintrag ? eintrag._row : "";

    const select = document.getElementById("form_wohnung_select");
    const selectGroup = document.getElementById("wohnungSelectGroup");
    const einheitInput = document.getElementById("form_einheit");
    const phaseInput = document.getElementById("form_phase");

    einheitInput.readOnly = false;
    phaseInput.readOnly = false;

    if (mode === "bearbeiten" || mode === "zukuenftig") {
        selectGroup.style.display = "none";
        document.getElementById("form_wohnung").value = wohnung;
    } else {
        selectGroup.style.display = "block";
        try {
            const data = await apiFetch("/api/wohnungen");
            select.innerHTML = data.map(w =>
                `<option value="${escapeHtml(w.name)}" ${w.name === wohnung ? "selected" : ""}>${escapeHtml(w.name)}</option>`
            ).join("");
        } catch {
            select.innerHTML = '<option value="">Fehler beim Laden</option>';
        }
    }

    for (const [col, fieldId] of Object.entries(FIELD_MAP)) {
        document.getElementById(fieldId).value = eintrag ? (eintrag[col] || "") : "";
    }

    if (mode === "zukuenftig") {
        einheitInput.value = einheit || "";
        einheitInput.readOnly = true;
        phaseInput.value = "zukünftig";
        phaseInput.readOnly = true;
    }

    const modal = new bootstrap.Modal(document.getElementById("eintragModal"));
    modal.show();
}

// ── Speichern ────────────────────────────────────────────

async function eintragSpeichern() {
    const mode = document.getElementById("form_mode").value;
    const wohnung = (mode === "bearbeiten" || mode === "zukuenftig")
        ? document.getElementById("form_wohnung").value
        : document.getElementById("form_wohnung_select").value;

    const payload = { wohnung: wohnung };

    if (mode === "bearbeiten") {
        payload._row = parseInt(document.getElementById("form_row").value);
    }

    for (const [col, fieldId] of Object.entries(FIELD_MAP)) {
        payload[col] = document.getElementById(fieldId).value;
    }

    const url = "/api/eintrag";
    const method = mode === "bearbeiten" ? "PUT" : "POST";

    try {
        const result = await apiFetch(url, {
            method: method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });

        showToast("Erfolg", result.message);
        const modal = bootstrap.Modal.getInstance(document.getElementById("eintragModal"));
        modal.hide();
        showDashboard();
    } catch (err) {
        // Fehler wird schon in apiFetch gezeigt
    }
}

// ── Löschen ──────────────────────────────────────────────

async function eintragLoeschen(wohnung, row) {
    if (!confirm("Diesen Eintrag wirklich löschen?")) {
        return;
    }

    try {
        const result = await apiFetch("/api/eintrag", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ wohnung: wohnung, _row: row })
        });

        showToast("Erfolg", result.message);
        showDashboard();
    } catch (err) {
        // Fehler wird schon in apiFetch gezeigt
    }
}

// ── Bereinigen ────────────────────────────────────────

async function bereinigen() {
    if (!confirm("Alle Mieteinträge mit abgelaufenem Bis-Datum löschen?\n\nDies entfernt die Einträge aus der Excel-Datei.")) {
        return;
    }

    try {
        const result = await apiFetch("/api/bereinigen", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
        });

        showToast("Bereinigung", result.message, true);
        showDashboard();
    } catch (err) {
        // Fehler wird schon in apiFetch gezeigt
    }
}

// ── App starten ──────────────────────────────────────────

document.addEventListener("DOMContentLoaded", () => {
    showDashboard();
});
