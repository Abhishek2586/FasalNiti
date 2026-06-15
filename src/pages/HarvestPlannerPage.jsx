// ════════════════════════════════════════════════════════════════════
// 🌾 HarvestPlannerPage — FasalNiti Disposal Decision Engine (DDE)
//    POST /api/harvest-plan
//    Ranks disposal actions by DDI (Disposal Decision Index):
//    price-forecast × decay/economics × harvest-timing × disease-severity
//    Shows price trend chart + decay curve inline.
// ════════════════════════════════════════════════════════════════════
import { useState } from "react";
import { DS } from "../constants/designSystem";
import { useApp } from "../context/AppContext";
import { fetchHarvestPlan, fetchPriceForecast } from "../api/agriBackend";
import { PageShell } from "../components/layout";
import { Card, FormGroup, Input, Btn, Spinner, ErrorCard, Tag } from "../components/ui";
import { LocationBanner } from "./shared";

const CROP_OPTIONS = ["onion","tomato","potato","wheat","soybean","rice","maize","cotton","mustard","chickpea","groundnut","sugarcane","banana"];

// ── Inline SVG price-trend sparkline ─────────────────────────────────────────
function PriceTrendChart({ forecasts = [], currentPrice, crop }) {
  if (!forecasts.length) return null;
  const W = 320, H = 100, PAD = 20;
  const slice = forecasts.slice(0, 42);
  const prices = [currentPrice, ...slice.map(f => f.price)].filter(Boolean);
  const lo = Math.min(...prices) * 0.95;
  const hi = Math.max(...prices) * 1.05;
  const scaleX = (i) => PAD + (i / (slice.length)) * (W - PAD * 2);
  const scaleY = (p) => H - PAD - ((p - lo) / (hi - lo + 1)) * (H - PAD * 2);

  const pts = slice.map((f, i) => `${scaleX(i + 1)},${scaleY(f.price)}`).join(" ");
  const confPts = [
    ...slice.map((f, i) => `${scaleX(i + 1)},${scaleY(f.priceHigh || f.price)}`),
    ...slice.map((f, i) => `${scaleX(slice.length - i)},${scaleY(slice[slice.length - 1 - i]?.priceLow || slice[slice.length - 1 - i]?.price)}`),
  ].join(" ");

  const trend  = slice.length > 1 && slice[slice.length - 1].price > slice[0].price ? "up" : "down";
  const color  = trend === "up" ? DS.green600 : DS.red500;

  return (
    <div style={{ marginBottom: 20, background: DS.slate50, borderRadius: DS.xl, padding: 16, border: `1px solid ${DS.slate200}` }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: DS.slate500, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 10 }}>
        📈 {crop} — 6 Week Price Forecast
        <span style={{ marginLeft: 8, color, fontWeight: 900 }}>{trend === "up" ? "▲ Rising" : "▼ Falling"}</span>
      </div>
      <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ display: "block", overflow: "visible" }}>
        {/* Confidence band */}
        <polygon points={confPts} fill={`${color}18`} />
        {/* Price line */}
        <polyline points={`${scaleX(0)},${scaleY(currentPrice)} ${pts}`}
          fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        {/* Today dot */}
        <circle cx={scaleX(0)} cy={scaleY(currentPrice)} r="5" fill={color} />
        {/* Labels */}
        <text x={PAD} y={H - 4} fontSize="10" fill={DS.slate400} fontWeight="600">Today</text>
        <text x={W - PAD} y={H - 4} fontSize="10" fill={DS.slate400} fontWeight="600" textAnchor="end">+6wk</text>
        <text x={PAD} y={scaleY(currentPrice) - 8} fontSize="10" fill={color} fontWeight="800">₹{currentPrice}</text>
      </svg>
    </div>
  );
}

// ── Decay curve mini-viz ──────────────────────────────────────────────────────
function DecayCurve({ decay = 1, maxDays = 30, currentPrice }) {
  if (!decay || decay < 0.01) return null;
  const W = 320, H = 80, PAD = 16;
  const days = Array.from({ length: Math.min(maxDays, 30) }, (_, i) => i);
  const scaleX = (d) => PAD + (d / days.length) * (W - PAD * 2);
  const value  = (d) => currentPrice * Math.max(0, 1 - (decay / 100) * d);
  const lo = 0, hi = currentPrice;
  const scaleY = (v) => H - PAD - ((v - lo) / (hi - lo + 1)) * (H - PAD * 2);
  const pts = days.map(d => `${scaleX(d)},${scaleY(value(d))}`).join(" ");

  return (
    <div style={{ marginBottom: 16, background: "#fff5f5", borderRadius: DS.xl, padding: 14, border: `1px solid #fecaca` }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: DS.red600, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 8 }}>
        ⏳ Value Decay Curve ({decay}%/day)
      </div>
      <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ display: "block" }}>
        <polyline points={pts} fill="none" stroke={DS.red500} strokeWidth="2" strokeLinecap="round" />
        <text x={PAD} y={H - 2} fontSize="9" fill={DS.red400} fontWeight="600">Day 0</text>
        <text x={W - PAD} y={H - 2} fontSize="9" fill={DS.red400} fontWeight="600" textAnchor="end">Day {days.length}</text>
      </svg>
    </div>
  );
}

// ── Action card (sell_now / store / dehydrate) ────────────────────────────────
function ActionCard({ action, rank }) {
  const isTop   = rank === 0;
  const icons   = { sell_now: "💸", store: "🏪", dehydrate: "☀️" };
  const labels  = { sell_now: "Sell Now", store: `Store ${action.waitDays}d`, dehydrate: "Dehydrate & Sell" };
  const colors  = { sell_now: DS.green600, store: DS.blue600, dehydrate: DS.amber600 };
  const color   = colors[action.action] || DS.slate600;
  const ddiPct  = action.ddiPercent ?? Math.round((action.ddi || 0) * 100);

  return (
    <div style={{
      background: isTop ? "linear-gradient(145deg,#f0fdf4,#dcfce7)" : DS.white,
      border: `2px solid ${isTop ? DS.green400 : DS.slate200}`,
      borderRadius: DS["2xl"], padding: 18,
      boxShadow: isTop ? DS.shadowGreenLg : DS.shadowSm,
      animation: `bounceIn 0.4s ease ${rank * 0.12}s both`,
      position: "relative",
    }}>
      {isTop && (
        <div style={{ position: "absolute", top: 12, right: 12, background: DS.amber400, borderRadius: DS.full, padding: "2px 10px", fontSize: 11, fontWeight: 800, color: DS.slate800 }}>
          ✅ RECOMMENDED
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
        <div style={{ width: 48, height: 48, borderRadius: DS.xl, background: `${color}18`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, flexShrink: 0 }}>
          {icons[action.action]}
        </div>
        <div>
          <div style={{ fontFamily: DS.fontDisplay, fontWeight: 800, fontSize: 18, color: DS.slate800 }}>
            {labels[action.action]}
          </div>
          {action.mandi && (
            <div style={{ fontSize: 12, color: DS.slate500, fontWeight: 600 }}>📍 {action.mandi}</div>
          )}
        </div>
      </div>

      {/* DDI score bar */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: DS.slate500, textTransform: "uppercase", letterSpacing: 0.5 }}>DDI Score</span>
          <span style={{ fontSize: 14, fontWeight: 900, color }}>{ddiPct}/100</span>
        </div>
        <div style={{ height: 6, borderRadius: DS.full, background: DS.slate100, overflow: "hidden" }}>
          <div style={{ height: "100%", width: `${ddiPct}%`, background: color, borderRadius: DS.full, transition: "width 0.8s ease" }} />
        </div>
      </div>

      {/* Net ₹/qtl */}
      <div style={{ background: DS.slate50, borderRadius: DS.lg, padding: "10px 14px", border: `1px solid ${DS.slate200}` }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: DS.slate400, textTransform: "uppercase", marginBottom: 2 }}>Expected Net ₹/Quintal</div>
        <div style={{ fontSize: 24, fontWeight: 900, color: DS.slate800 }}>
          ₹{(action.expectedNetRs || 0).toLocaleString()}
        </div>
        <div style={{ fontSize: 11, color: DS.slate400, fontWeight: 600 }}>
          Range: ₹{(action.netLow || 0).toLocaleString()} – ₹{(action.netHigh || 0).toLocaleString()}
        </div>
      </div>

      {action.explanation && (
        <div style={{ marginTop: 10, fontSize: 13, color: DS.slate600, lineHeight: 1.7, background: DS.slate50, borderRadius: DS.md, padding: "8px 12px" }}>
          💡 {action.explanation}
        </div>
      )}
    </div>
  );
}

// ── Harvest window status bar ─────────────────────────────────────────────────
function HarvestWindowBar({ hw }) {
  if (!hw) return null;
  return (
    <div style={{ background: hw.ddeActive ? "#f0fdf4" : DS.slate50, border: `1.5px solid ${hw.ddeActive ? DS.green400 : DS.slate200}`, borderRadius: DS.xl, padding: 16, marginBottom: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <span style={{ fontSize: 20 }}>{hw.ddeActive ? "🚨" : hw.ddeApproaching ? "⏳" : "🌱"}</span>
        <div>
          <div style={{ fontWeight: 800, color: hw.ddeActive ? DS.green800 : DS.slate800, fontSize: 14 }}>
            Harvest Window Status
          </div>
          <div style={{ fontSize: 12, color: DS.slate500, fontWeight: 600 }}>{hw.status}</div>
        </div>
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <Tag label={`GDD: ${hw.gddAccumulated || 0} / ${hw.gddToMaturity || 1200}`} color={DS.amber600} />
        <Tag label={`${hw.maturityPercent || 0}% mature`} color={DS.green600} />
        <Tag label={`${hw.daysToHarvest || 0} days to harvest`} color={DS.blue600} />
        {hw.daysSinceSowing > 0 && <Tag label={`Sown ${hw.daysSinceSowing}d ago`} color={DS.slate500} />}
      </div>
    </div>
  );
}

// ── Nearby Mandi list ─────────────────────────────────────────────────────────
function MandiList({ mandis = [] }) {
  if (!mandis.length) return null;
  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: DS.slate500, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 8 }}>
        🏪 Nearby Mandis
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {mandis.map((m, i) => (
          <div key={i} style={{ background: DS.white, border: `1px solid ${DS.slate200}`, borderRadius: DS.lg, padding: "8px 12px" }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: DS.slate700 }}>{m.name}</div>
            <div style={{ fontSize: 14, fontWeight: 900, color: DS.green700 }}>₹{m.price?.toLocaleString()}</div>
            <div style={{ fontSize: 10, color: m.trend === "up" ? DS.green600 : m.trend === "down" ? DS.red500 : DS.slate400, fontWeight: 700 }}>
              {m.trend === "up" ? "▲" : m.trend === "down" ? "▼" : "—"} {m.trend}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export function HarvestPlannerPage() {
  const { loc, location } = useApp();
  const [form, setForm] = useState({
    crop: "onion", district: "", state: "", harvestQtl: "10",
    diseaseSeverity: "0", sowingDate: "", plantingRefId: "",
  });
  const [result, setResult]   = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState(null);
  const [forecasts, setForecasts] = useState([]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleSubmit = async () => {
    setLoading(true); setError(null); setResult(null);
    try {
      const payload = {
        ...form,
        lat: loc?.lat, lon: loc?.lon,
        state: form.state || loc?.state || "",
        harvestQtl: +form.harvestQtl || 10,
        diseaseSeverity: +form.diseaseSeverity || 0,
      };
      // Run DDE
      const data = await fetchHarvestPlan(payload);
      setResult(data);
      // Also fetch full short-horizon forecast for chart
      const fc = await fetchPriceForecast({ crop: form.crop, district: form.district, state: form.state || loc?.state || "", horizon: "short" }).catch(() => null);
      setForecasts(fc?.forecasts || data?.priceOutlook?.forecasts || []);
    } catch (e) {
      setError(e.message || "Harvest plan failed. Check backend.");
    }
    setLoading(false);
  };

  const econ = result?.actions?.[0]; // top action for decay curve
  const economics = {}; // will come from backend in future

  return (
    <PageShell title="FasalNiti — Harvest Planner" icon="🌾">
      <LocationBanner loc={loc} onRequest={location.requestLocation} loading={location.loading} />

      {/* Input card */}
      <Card style={{ marginBottom: 24 }}>
        <div style={{ fontSize: 13, color: DS.slate500, fontWeight: 600, marginBottom: 16, lineHeight: 1.6 }}>
          Enter harvest details to get a <strong>Disposal Decision Index (DDI)</strong> — 
          ranked actions: <em>Sell Now / Store / Dehydrate</em>, with expected ₹/quintal net of decay and costs.
          If disease was detected, enter its severity score to trigger DDE re-ranking.
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 14 }}>
          <FormGroup label="Crop">
            <select value={form.crop} onChange={e => set("crop", e.target.value)} style={{
              width: "100%", padding: "11px 14px", border: `1.5px solid ${DS.slate200}`, borderRadius: DS.md,
              fontSize: 14, fontWeight: 700, color: DS.slate800, background: DS.white, cursor: "pointer",
            }}>
              {CROP_OPTIONS.map(c => <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>)}
            </select>
          </FormGroup>
          <FormGroup label="Harvest Quantity (Quintals)">
            <Input type="number" value={form.harvestQtl} onChange={e => set("harvestQtl", e.target.value)} placeholder="e.g. 20" min="1" />
          </FormGroup>
          <FormGroup label="Disease Severity (0–1)">
            <Input type="number" value={form.diseaseSeverity} onChange={e => set("diseaseSeverity", e.target.value)} placeholder="0 = none, 1 = critical" min="0" max="1" step="0.1" />
          </FormGroup>
          <FormGroup label="Sowing Date (optional)">
            <Input type="date" value={form.sowingDate} onChange={e => set("sowingDate", e.target.value)} />
          </FormGroup>
          <FormGroup label="District (optional)">
            <Input value={form.district} onChange={e => set("district", e.target.value)} placeholder="e.g. Nashik" />
          </FormGroup>
          <FormGroup label="State (optional)">
            <Input value={form.state} onChange={e => set("state", e.target.value)} placeholder="e.g. Maharashtra" />
          </FormGroup>
        </div>

        {form.diseaseSeverity > 0 && (
          <div style={{ marginTop: 12, padding: "10px 14px", background: "#fff5f5", borderRadius: DS.lg, border: `1px solid #fecaca`, fontSize: 13, fontWeight: 700, color: DS.red700 }}>
            ⚠️ Disease severity {form.diseaseSeverity} detected — DDE will apply re-ranking toward earlier disposal.
          </div>
        )}

        <div style={{ marginTop: 20 }}>
          <Btn onClick={handleSubmit} disabled={loading} size="full"
            style={{ background: "linear-gradient(135deg,#7c2d12,#c2410c)", fontSize: 16 }}>
            {loading ? "⏳ Computing DDI…" : "🌾 Get Harvest & Disposal Plan"}
          </Btn>
        </div>
      </Card>

      {loading && <Spinner />}
      {error && <ErrorCard msg={error} />}

      {result && (
        <div style={{ animation: "fadeSlideIn 0.4s ease" }}>
          {/* Harvest window status */}
          <HarvestWindowBar hw={result.harvestWindow} />

          {/* Price chart */}
          <PriceTrendChart
            forecasts={forecasts.length ? forecasts : result.priceOutlook?.forecasts || []}
            currentPrice={result.priceOutlook?.today || 1000}
            crop={form.crop}
          />

          {/* Price outlook */}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 20 }}>
            <Tag label={`Today ₹${result.priceOutlook?.today?.toLocaleString()}`} color={DS.slate700} />
            <Tag label={`7d ₹${result.priceOutlook?.in7days?.toLocaleString()}`} color={result.priceOutlook?.trend === "up" ? DS.green600 : DS.red500} />
            <Tag label={`14d ₹${result.priceOutlook?.in14days?.toLocaleString()}`} color={result.priceOutlook?.trend === "up" ? DS.green600 : DS.red500} />
            <Tag label={result.priceOutlook?.trend === "up" ? "📈 Price Rising" : "📉 Price Falling"} color={result.priceOutlook?.trend === "up" ? DS.green600 : DS.red500} />
          </div>

          {/* Nearby mandis */}
          <MandiList mandis={result.priceOutlook?.nearbyMandis || []} />

          {/* Disease alert if triggered */}
          {result.triggeredByDisease && (
            <div style={{ marginBottom: 16, padding: "12px 16px", background: "#fff5f5", border: `1.5px solid #fca5a5`, borderRadius: DS.xl, fontSize: 14, fontWeight: 700, color: DS.red700 }}>
              🔴 Disease severity triggered DDE re-ranking — early/salvage disposal prioritised.
            </div>
          )}

          {/* GADI DDI ranking */}
          <h3 style={{ fontFamily: DS.fontDisplay, fontWeight: 800, fontSize: 20, color: DS.slate800, marginBottom: 16 }}>
            🏆 Disposal Action Rankings (DDI)
          </h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 18 }}>
            {result.actions?.map((action, i) => (
              <ActionCard key={action.action} action={action} rank={i} />
            ))}
          </div>

          {/* Voice explanation */}
          {result.voiceExplanation && (
            <div style={{ marginTop: 20, background: DS.green900, borderRadius: DS["2xl"], padding: 20, color: DS.white }}>
              <div style={{ fontSize: 12, fontWeight: 800, textTransform: "uppercase", letterSpacing: 0.5, opacity: 0.7, marginBottom: 8 }}>
                🎤 FasalNiti Voice Explanation (Hindi)
              </div>
              <div style={{ fontSize: 14, lineHeight: 1.8 }}>{result.voiceExplanation}</div>
            </div>
          )}

          {/* GADI weight legend */}
          {result.gadiWeights && (
            <div style={{ marginTop: 16, background: DS.slate50, borderRadius: DS.lg, padding: "12px 16px", border: `1px solid ${DS.slate200}` }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: DS.slate500, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 8 }}>
                🧠 GADI Weights (DDI Formula)
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {Object.entries(result.gadiWeights).map(([k, v]) => (
                  <span key={k} style={{ background: DS.white, border: `1px solid ${DS.slate200}`, borderRadius: DS.full, padding: "3px 10px", fontSize: 11, fontWeight: 700, color: DS.slate700 }}>
                    {k}: {Math.round(v * 100)}%
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </PageShell>
  );
}
