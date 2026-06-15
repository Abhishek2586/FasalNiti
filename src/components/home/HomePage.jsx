// ══════════════════════════════════════════════
// 🏠 FasalNiti — Home Page
// ══════════════════════════════════════════════
import { useState } from "react";
import { DS } from "../../constants/designSystem";
import { useApp } from "../../context/AppContext";
import { useAuth } from "../../context/AuthContext";
import { TIPS, FEATURE_META } from "../../constants/data";

const ENGINE_KEYS = ["plantingAdvisor", "harvestPlanner"];

function FeatureCard({ onClick, icon, color, accent, bgLight, title, desc, delay, locked, badge }) {
  const [hov, setHov] = useState(false);
  const isEngine = badge === "NEW";
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        display: "flex", flexDirection: "column", alignItems: "flex-start",
        gap: 12, padding: isEngine ? "28px" : "24px",
        background: isEngine
          ? hov ? `linear-gradient(135deg, ${color}22, ${accent}18)` : `linear-gradient(135deg, ${color}10, ${accent}08)`
          : DS.white,
        border: `${isEngine ? 2 : 1.5}px solid ${hov ? accent + "80" : isEngine ? accent + "50" : DS.slate200}`,
        borderRadius: DS["2xl"],
        cursor: "pointer",
        transition: "all 0.25s cubic-bezier(0.4,0,0.2,1)",
        transform: hov ? "translateY(-4px)" : "translateY(0)",
        boxShadow: hov
          ? `0 16px 40px ${accent}25, 0 4px 12px ${accent}15`
          : isEngine ? `0 4px 16px ${accent}18` : DS.shadowSm,
        animation: `fadeSlideIn 0.4s ease ${delay}s both`,
        textAlign: "left",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {badge && (
        <div style={{
          position: "absolute", top: 10, right: 10,
          background: isEngine ? `linear-gradient(135deg, ${color}, ${accent})` : DS.slate700,
          color: "#fff",
          borderRadius: DS.full, padding: "2px 10px",
          fontSize: 11, fontWeight: 800, letterSpacing: 0.5,
        }}>{badge}</div>
      )}
      {locked && !badge && (
        <div style={{
          position: "absolute", top: 10, right: 10,
          background: DS.slate700, color: DS.white,
          borderRadius: DS.full, padding: "2px 8px",
          fontSize: 11, fontWeight: 700, opacity: 0.75,
        }}>🔒</div>
      )}
      <div style={{
        width: isEngine ? 60 : 56, height: isEngine ? 60 : 56, borderRadius: DS.xl,
        background: hov ? `linear-gradient(135deg, ${color}, ${accent})` : bgLight,
        display: "flex", alignItems: "center", justifyContent: "center",
        fontSize: isEngine ? 28 : 26, transition: "all 0.25s", flexShrink: 0,
        boxShadow: hov ? `0 8px 20px ${accent}35` : "none",
      }}>{icon}</div>
      <div style={{ flex: 1 }}>
        <div style={{
          fontFamily: DS.fontBody, fontWeight: 800, fontSize: isEngine ? 17 : 16,
          color: hov ? accent : isEngine ? accent : DS.slate800,
          marginBottom: 6, transition: "color 0.2s",
        }}>{title}</div>
        <div style={{ fontSize: 13, fontWeight: 500, color: DS.slate500, lineHeight: 1.55 }}>{desc}</div>
      </div>
      <div style={{
        fontSize: 13, fontWeight: 700, color: accent,
        display: "flex", alignItems: "center", gap: 4,
        opacity: hov ? 1 : 0, transition: "opacity 0.2s",
      }}>
        {locked ? "Login to use →" : "Open →"}
      </div>
    </button>
  );
}

export function HomePage() {
  const { t, navigate } = useApp();
  const { isLoggedIn, user } = useAuth();
  const tipIdx = useState(() => Math.floor(Math.random() * TIPS.length))[0];

  const engines = FEATURE_META.filter(f => ENGINE_KEYS.includes(f.key));
  const tools   = FEATURE_META.filter(f => !ENGINE_KEYS.includes(f.key));

  return (
    <div style={{ animation: "fadeSlideIn 0.4s ease" }}>
      {/* Hero */}
      <div style={{
        background: DS.gradientHero, borderRadius: DS["2xl"],
        padding: "clamp(24px,5vw,48px) clamp(20px,5vw,40px)",
        marginBottom: 28, color: DS.white,
        position: "relative", overflow: "hidden",
      }}>
        <div style={{ position:"absolute",top:-40,right:-40,width:200,height:200,background:"rgba(255,255,255,0.04)",borderRadius:DS.full }} />
        <div style={{ position:"absolute",bottom:-60,left:20,width:160,height:160,background:"rgba(255,255,255,0.03)",borderRadius:DS.full }} />
        <div style={{ position: "relative" }}>
          <div style={{ fontSize: "clamp(36px,7vw,56px)", marginBottom: 8 }}>🌾</div>
          <h1 style={{ fontFamily: DS.fontDisplay, fontWeight: 800, fontSize: "clamp(28px,6vw,46px)", lineHeight: 1.15, marginBottom: 10 }}>
            {isLoggedIn ? `Welcome, ${user.name.split(" ")[0]}! 👋` : "FasalNiti"}
          </h1>
          <p style={{ fontSize: "clamp(13px,2.5vw,17px)", opacity: 0.82, fontWeight: 500, maxWidth: 460, lineHeight: 1.5 }}>
            {t.appTag}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 16 }}>
            <div style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              background: "rgba(255,255,255,0.15)",
              padding: "7px 16px", borderRadius: DS.full,
              backdropFilter: "blur(10px)", border: "1px solid rgba(255,255,255,0.2)",
            }}>
              <span style={{ fontSize: 13 }}>✦</span>
              <span style={{ fontSize: 12, fontWeight: 700 }}>Price-Aware · AI-Powered · Multilingual</span>
            </div>
            {!isLoggedIn && (
              <button onClick={() => navigate("auth")} style={{
                display: "inline-flex", alignItems: "center", gap: 6,
                background: DS.amber400,
                padding: "7px 18px", borderRadius: DS.full,
                border: "none", cursor: "pointer",
                color: DS.slate800, fontWeight: 800, fontSize: 13,
                boxShadow: "0 4px 16px rgba(251,191,36,0.4)",
                fontFamily: DS.fontBody,
              }}>
                🔑 Login / Register
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Login prompt */}
      {!isLoggedIn && (
        <div style={{
          background: `linear-gradient(135deg, ${DS.green800}18, ${DS.green600}10)`,
          border: `1.5px solid ${DS.green500}40`,
          borderRadius: DS.xl, padding: "14px 20px",
          marginBottom: 20, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap",
        }}>
          <span style={{ fontSize: 22, flexShrink: 0 }}>🌱</span>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800, color: DS.green700, fontSize: 14, marginBottom: 2 }}>Create a free account to access all features</div>
            <div style={{ fontSize: 13, color: DS.slate500, fontWeight: 500 }}>Price-aware crop decisions, harvest planning, disease detection — all free.</div>
          </div>
          <button onClick={() => navigate("auth")} style={{
            background: DS.green600, color: DS.white, border: "none", borderRadius: DS.md,
            padding: "8px 18px", fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: DS.fontBody,
          }}>Get Started →</button>
        </div>
      )}

      {/* FasalNiti Tip */}
      <div style={{
        background: `linear-gradient(135deg, ${DS.amber500}15, ${DS.amber400}10)`,
        border: `1.5px solid ${DS.amber400}40`,
        borderRadius: DS.xl, padding: "16px 20px",
        marginBottom: 28, display: "flex", alignItems: "flex-start", gap: 12,
      }}>
        <span style={{ fontSize: 24, flexShrink: 0 }}>💡</span>
        <div>
          <div style={{ fontWeight: 800, color: DS.amber600, fontSize: 12, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 }}>{t.tipOfDay}</div>
          <div style={{ fontSize: 14, fontWeight: 600, color: DS.slate700, lineHeight: 1.6 }}>{TIPS[tipIdx]}</div>
        </div>
      </div>

      {/* Decision Engines — hero section */}
      <div style={{ marginBottom: 28 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
          <div style={{ width: 4, height: 24, background: "linear-gradient(180deg,#16a34a,#c2410c)", borderRadius: 4 }} />
          <h2 style={{ fontFamily: DS.fontDisplay, fontWeight: 800, fontSize: 20, color: DS.slate800, margin: 0 }}>
            🧠 FasalNiti Decision Engines
          </h2>
          <span style={{ background: "#f0fdf4", color: "#16a34a", border: "1px solid #bbf7d0", borderRadius: 20, padding: "2px 12px", fontSize: 12, fontWeight: 800 }}>CORE</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 16 }}>
          {engines.map(({ key, icon, color, accent, bgLight, badge }, i) => (
            <FeatureCard
              key={key}
              onClick={() => navigate(key)}
              icon={icon} color={color} accent={accent} bgLight={bgLight}
              title={t[key] || key} desc={t[`${key}Desc`] || ""}
              delay={i * 0.05}
              locked={!isLoggedIn}
              badge={badge}
            />
          ))}
        </div>
      </div>

      {/* Supporting Tools */}
      <h2 style={{ fontFamily: DS.fontDisplay, fontWeight: 700, fontSize: 18, color: DS.slate600, marginBottom: 14 }}>
        Supporting Tools
      </h2>
      <div className="responsive-grid-3">
        {tools.map(({ key, icon, color, accent, bgLight }, i) => (
          <FeatureCard
            key={key}
            onClick={() => navigate(key)}
            icon={icon} color={color} accent={accent} bgLight={bgLight}
            title={t[key] || key} desc={t[`${key}Desc`] || ""}
            delay={i * 0.04}
            locked={!isLoggedIn}
          />
        ))}
      </div>
    </div>
  );
}