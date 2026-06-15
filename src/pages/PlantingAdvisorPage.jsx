// ════════════════════════════════════════════════════════════════════
// 🌱 PlantingAdvisorPage — FasalNiti Planting Decision Engine (PDE)
//    POST /api/planting-plan
//    Ranks crops by PDI (Planting Decision Index):
//    soil suitability × expected yield × season-ahead price × profit
// ════════════════════════════════════════════════════════════════════
import { useState } from "react";
import { DS } from "../constants/designSystem";
import { useApp } from "../context/AppContext";
import { fetchPlantingPlan, fetchConfirmSowing } from "../api/agriBackend";
import { PageShell } from "../components/layout";
import { Card, FormGroup, Input, Btn, Spinner, ErrorCard, Tag } from "../components/ui";
import { LocationBanner } from "./shared";

// ── Gradient bar for PDI score ────────────────────────────────────────────────
function PDIBar({ value }) {
  const pct = Math.round(value * 100);
  const color = pct >= 70 ? DS.green600 : pct >= 45 ? DS.amber500 : DS.red500;
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: DS.slate500, textTransform: "uppercase", letterSpacing: 0.5 }}>
          PDI Score
        </span>
        <span style={{ fontSize: 15, fontWeight: 900, color }}>{pct}/100</span>
      </div>
      <div style={{ height: 8, borderRadius: DS.full, background: DS.slate100, overflow: "hidden" }}>
        <div style={{
          height: "100%", width: `${pct}%`, borderRadius: DS.full,
          background: `linear-gradient(90deg, ${color}aa, ${color})`,
          transition: "width 0.8s ease",
        }} />
      </div>
    </div>
  );
}

// ── Score breakdown mini-bars ─────────────────────────────────────────────────
function ScoreBreakdown({ item }) {
  const rows = [
    { label: "Soil Suitability", value: item.suitabilityScore, color: DS.green600 },
    { label: "Yield Potential",  value: item.yieldScore,       color: DS.blue600  },
    { label: "Price Signal",     value: item.priceScore,       color: DS.amber600 },
    { label: "Economics",        value: item.economicsScore,   color: DS.emerald600 },
  ];
  return (
    <div style={{ marginTop: 12, borderTop: `1px solid ${DS.slate100}`, paddingTop: 12 }}>
      {rows.map((r) => (
        <div key={r.label} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
          <span style={{ fontSize: 11, color: DS.slate500, width: 110, flexShrink: 0, fontWeight: 600 }}>{r.label}</span>
          <div style={{ flex: 1, height: 6, borderRadius: DS.full, background: DS.slate100, overflow: "hidden" }}>
            <div style={{
              height: "100%", width: `${Math.round((r.value || 0) * 100)}%`,
              background: r.color, borderRadius: DS.full, transition: "width 0.6s ease",
            }} />
          </div>
          <span style={{ fontSize: 11, fontWeight: 800, color: r.color, width: 28, textAlign: "right" }}>
            {Math.round((r.value || 0) * 100)}
          </span>
        </div>
      ))}
    </div>
  );
}

// ── Single crop card ──────────────────────────────────────────────────────────
function CropCard({ item, rank, onConfirm, confirmed }) {
  const [expanded, setExpanded] = useState(false);
  const isTop = rank === 0;
  const profit = item.expectedProfit;

  return (
    <div style={{
      background: isTop ? "linear-gradient(145deg,#f0fdf4,#dcfce7)" : DS.white,
      border: `2px solid ${isTop ? DS.green400 : DS.slate200}`,
      borderRadius: DS["2xl"], padding: 20,
      boxShadow: isTop ? DS.shadowGreenLg : DS.shadowSm,
      animation: `bounceIn 0.4s ease ${rank * 0.1}s both`,
      position: "relative", overflow: "hidden",
      transition: "transform 0.2s, box-shadow 0.2s",
    }}
      onMouseEnter={e => { e.currentTarget.style.transform = "translateY(-3px)"; e.currentTarget.style.boxShadow = DS.shadowLg; }}
      onMouseLeave={e => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.boxShadow = isTop ? DS.shadowGreenLg : DS.shadowSm; }}
    >
      {isTop && (
        <div style={{
          position: "absolute", top: 12, right: 12,
          background: DS.amber400, borderRadius: DS.full,
          padding: "3px 10px", fontSize: 11, fontWeight: 800, color: DS.slate800,
        }}>🏆 TOP PICK</div>
      )}

      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
        <div style={{
          width: 44, height: 44, borderRadius: DS.xl,
          background: isTop ? DS.green600 : DS.slate700,
          display: "flex", alignItems: "center", justifyContent: "center",
          color: DS.white, fontWeight: 900, fontSize: 18, flexShrink: 0,
        }}>
          {rank + 1}
        </div>
        <div>
          <div style={{ fontFamily: DS.fontDisplay, fontWeight: 800, fontSize: 20, color: isTop ? DS.green800 : DS.slate800, textTransform: "capitalize" }}>
            {item.crop}
          </div>
          <div style={{ fontSize: 12, color: DS.slate500, fontWeight: 600 }}>
            ~{item.expectedYieldQtl} qtl/acre · ₹{item.forecastedPrice?.toLocaleString()}/qtl forecast
          </div>
        </div>
      </div>

      {/* PDI bar */}
      <PDIBar value={item.pdi} />

      {/* Profit summary */}
      <div style={{
        marginTop: 14, background: profit >= 0 ? DS.green50 : "#fff5f5",
        borderRadius: DS.lg, padding: "12px 14px",
        border: `1px solid ${profit >= 0 ? DS.green200 : "#fecaca"}`,
      }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: DS.slate500, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 2 }}>
          Expected Profit / Acre
        </div>
        <div style={{ fontSize: 22, fontWeight: 900, color: profit >= 0 ? DS.green700 : DS.red600 }}>
          ₹{Math.abs(profit).toLocaleString()}
          <span style={{ fontSize: 13, fontWeight: 600, color: DS.slate400 }}>{profit >= 0 ? " gain" : " loss"}</span>
        </div>
        <div style={{ fontSize: 11, color: DS.slate400, marginTop: 2, fontWeight: 600 }}>
          Range: ₹{item.profitLow?.toLocaleString()} – ₹{item.profitHigh?.toLocaleString()}
        </div>
      </div>

      {/* Explanation (expandable) */}
      <button onClick={() => setExpanded(e => !e)} style={{
        width: "100%", marginTop: 12, padding: "8px 0",
        background: "none", border: `1px dashed ${DS.slate300}`, borderRadius: DS.md,
        color: DS.slate500, fontSize: 12, fontWeight: 700, cursor: "pointer",
        transition: "all 0.2s",
      }}>
        {expanded ? "▲ Hide Details" : "▼ Why this rank?"}
      </button>

      {expanded && (
        <>
          <ScoreBreakdown item={item} />
          {item.explanation && (
            <div style={{ marginTop: 10, fontSize: 13, color: DS.slate600, lineHeight: 1.7, background: DS.slate50, borderRadius: DS.md, padding: "10px 12px" }}>
              💡 {item.explanation}
            </div>
          )}
        </>
      )}

      {/* Confirm sowing */}
      {isTop && (
        <div style={{ marginTop: 14 }}>
          {confirmed === item.crop ? (
            <div style={{ padding: "10px 14px", background: DS.green100, borderRadius: DS.lg, textAlign: "center", fontWeight: 700, color: DS.green800, fontSize: 14 }}>
              ✅ Sowing confirmed! GDD tracking started.
            </div>
          ) : (
            <Btn onClick={() => onConfirm(item.crop)} size="full" style={{ marginTop: 0, background: DS.green700 }}>
              ✅ Confirm Sowing {item.crop}
            </Btn>
          )}
        </div>
      )}
    </div>
  );
}

// ── GADI Weight Legend ────────────────────────────────────────────────────────
function GADILegend({ weights }) {
  if (!weights) return null;
  const entries = Object.entries(weights);
  return (
    <div style={{ background: DS.slate50, borderRadius: DS.lg, padding: "12px 16px", marginBottom: 20, border: `1px solid ${DS.slate200}` }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: DS.slate500, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 8 }}>
        🧠 GADI Weights (PDI Formula)
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {entries.map(([k, v]) => (
          <span key={k} style={{
            background: DS.white, border: `1px solid ${DS.slate200}`, borderRadius: DS.full,
            padding: "3px 10px", fontSize: 11, fontWeight: 700, color: DS.slate700,
          }}>
            {k}: {Math.round(v * 100)}%
          </span>
        ))}
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export function PlantingAdvisorPage() {
  const { loc, location } = useApp();
  const [form, setForm] = useState({ N: "", P: "", K: "", ph: "", rainfall: "", fieldAcres: "1", district: "", state: "" });
  const [result, setResult]       = useState(null);
  const [loading, setLoading]     = useState(false);
  const [error, setError]         = useState(null);
  const [confirmed, setConfirmed] = useState(null);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const isValid = ["N","P","K","ph","rainfall"].every(k => form[k] !== "");

  const handleSubmit = async () => {
    setLoading(true); setError(null); setResult(null);
    try {
      const payload = {
        ...form,
        lat: loc?.lat, lon: loc?.lon,
        state: form.state || loc?.state || "",
      };
      const data = await fetchPlantingPlan(payload);
      setResult(data);
    } catch (e) {
      setError(e.message || "Planting plan failed. Check backend.");
    }
    setLoading(false);
  };

  const handleConfirm = async (crop) => {
    if (!result?.recommendationId) return;
    try {
      await fetchConfirmSowing({ recommendationId: result.recommendationId, chosenCrop: crop });
      setConfirmed(crop);
    } catch (e) { setError(e.message); }
  };

  return (
    <PageShell title="FasalNiti — Planting Advisor" icon="🌱">
      <LocationBanner loc={loc} onRequest={location.requestLocation} loading={location.loading} />

      {/* Input card */}
      <Card style={{ marginBottom: 24 }}>
        <div style={{ fontSize: 13, color: DS.slate500, fontWeight: 600, marginBottom: 16, lineHeight: 1.6 }}>
          Enter soil test values to get a <strong>Planting Decision Index (PDI)</strong> — crops ranked by
          expected profit per acre based on soil suitability, yield model, and season-ahead price forecast.
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 14 }}>
          {[
            { k:"N", label:"Nitrogen — N (kg/ha)", placeholder:"e.g. 80" },
            { k:"P", label:"Phosphorus — P (kg/ha)", placeholder:"e.g. 50" },
            { k:"K", label:"Potassium — K (kg/ha)", placeholder:"e.g. 40" },
            { k:"ph", label:"Soil pH", placeholder:"e.g. 6.5" },
            { k:"rainfall", label:"Annual Rainfall (mm)", placeholder:"e.g. 120" },
            { k:"fieldAcres", label:"Field Size (Acres)", placeholder:"e.g. 2" },
          ].map(({ k, label, placeholder }) => (
            <FormGroup key={k} label={label}>
              <Input type="number" value={form[k]} onChange={e => set(k, e.target.value)} placeholder={placeholder} min="0" />
            </FormGroup>
          ))}
          <FormGroup label="District (optional)">
            <Input value={form.district} onChange={e => set("district", e.target.value)} placeholder="e.g. Nashik" />
          </FormGroup>
          <FormGroup label="State (optional)">
            <Input value={form.state} onChange={e => set("state", e.target.value)} placeholder="e.g. Maharashtra" />
          </FormGroup>
        </div>

        <div style={{ marginTop: 20 }}>
          <Btn onClick={handleSubmit} disabled={!isValid || loading} size="full"
            style={{ background: "linear-gradient(135deg,#14532d,#16a34a)", fontSize: 16, letterSpacing: 0.3 }}>
            {loading ? "⏳ Computing PDI Rankings…" : "🌱 Get Planting Decision Index"}
          </Btn>
        </div>
      </Card>

      {loading && <Spinner />}
      {error && <ErrorCard msg={error} />}

      {result && (
        <div style={{ animation: "fadeSlideIn 0.4s ease" }}>
          {/* Context banner */}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
            {result.weather?.temperature && (
              <Tag label={`🌡️ ${result.weather.temperature}°C`} color={DS.amber600} />
            )}
            {result.weather?.humidity && (
              <Tag label={`💧 ${result.weather.humidity}% humidity`} color={DS.blue600} />
            )}
            {(result.location?.state || result.location?.district) && (
              <Tag label={`📍 ${result.location.district || result.location.state}`} color={DS.green700} />
            )}
            <Tag label={`🌾 ${result.fieldAcres} acre`} color={DS.slate600} />
          </div>

          {/* GADI weight legend */}
          <GADILegend weights={result.gadiWeights} />

          {/* Crop rankings */}
          <h3 style={{ fontFamily: DS.fontDisplay, fontWeight: 800, fontSize: 20, color: DS.slate800, marginBottom: 16 }}>
            📊 Crop Rankings by PDI
          </h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 18 }}>
            {result.rankings?.map((item, i) => (
              <CropCard key={item.crop} item={item} rank={i} onConfirm={handleConfirm} confirmed={confirmed} />
            ))}
          </div>

          {/* Voice explanation */}
          {result.voiceExplanation && (
            <div style={{ marginTop: 20, background: DS.green900, borderRadius: DS["2xl"], padding: 20, color: DS.white }}>
              <div style={{ fontSize: 12, fontWeight: 800, textTransform: "uppercase", letterSpacing: 0.5, opacity: 0.7, marginBottom: 8 }}>
                🎤 FasalNiti Voice Explanation
              </div>
              <div style={{ fontSize: 14, lineHeight: 1.7 }}>{result.voiceExplanation}</div>
            </div>
          )}
        </div>
      )}
    </PageShell>
  );
}
