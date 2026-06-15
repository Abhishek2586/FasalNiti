// services/chatbot.service.js
// FasalNiti — Multilingual AI Advisor
//   1st: Groq (llama-3.3-70b) — fast, free, bilingual  ← PRIMARY (real key)
//   2nd: Gemini 1.5 Flash     — if Groq fails
//   3rd: HuggingFace Mistral  — fallback
//   4th: Rule-based           — always works
const axios = require("axios");

const SYSTEM = `You are FasalNiti AI — an expert agriculture advisor for Indian farmers.
Give practical, specific advice on: crops, soil, irrigation, fertilizers, pest/disease control,
weather, mandi prices, and government schemes.
If the user writes in Hindi, Punjabi, Telugu, Tamil, Kannada, Bengali, Gujarati, or Marathi,
always reply in the same language. Keep replies concise, friendly, and actionable.
Use emojis sparingly to make answers easy to read.
Always recommend consulting local KVK (Krishi Vigyan Kendra) for serious issues.`;

const getChatbotResponse = async (message, history = []) => {
  const groqKey   = process.env.GROQ_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;
  const hfKey     = process.env.HUGGINGFACE_API_KEY;

  // ── 1. Try Groq first (llama-3.3-70b — fast, free, excellent Hindi) ──────
  if (groqKey && groqKey !== "your_groq_key_here") {
    try {
      const messages = [
        { role: "system", content: SYSTEM },
        ...history.slice(-8).map((m) => ({
          role: m.role === "assistant" ? "assistant" : "user",
          content: m.content,
        })),
        { role: "user", content: message },
      ];

      const { data } = await axios.post(
        "https://api.groq.com/openai/v1/chat/completions",
        {
          model: "llama-3.3-70b-versatile",
          messages,
          temperature: 0.7,
          max_tokens: 500,
        },
        {
          headers: {
            Authorization: `Bearer ${groqKey}`,
            "Content-Type": "application/json",
          },
          timeout: 15000,
        }
      );

      const text = data?.choices?.[0]?.message?.content?.trim();
      if (text) return { reply: text, model: "Groq (Llama-3.3-70b)" };
    } catch (err) {
      console.warn("Groq chatbot error:", err.response?.data?.error?.message || err.message);
    }
  }

  // ── 2. Fallback: Gemini 1.5 Flash ─────────────────────────────────────────
  if (geminiKey && geminiKey !== "your_gemini_key_here" && !geminiKey.startsWith("AQ.")) {
    try {
      const geminiHistory = history.slice(-6).map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));

      const body = {
        system_instruction: { parts: [{ text: SYSTEM }] },
        contents: [
          ...geminiHistory,
          { role: "user", parts: [{ text: message }] },
        ],
        generationConfig: { temperature: 0.7, maxOutputTokens: 400, topP: 0.95 },
      };

      const { data } = await axios.post(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${geminiKey}`,
        body,
        { headers: { "Content-Type": "application/json" }, timeout: 15000 }
      );

      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (text) return { reply: text, model: "Gemini 1.5 Flash" };
    } catch (err) {
      console.warn("Gemini error:", err.response?.data?.error?.message || err.message);
    }
  }

  // ── 3. Fallback: HuggingFace Mistral-7B ───────────────────────────────────
  if (hfKey && hfKey !== "your_huggingface_api_key_here") {
    try {
      const historyText = history
        .slice(-4)
        .map((m) => m.role === "user" ? `[INST] ${m.content} [/INST]` : `${m.content}`)
        .join("\n");

      const prompt = `<s>[INST] ${SYSTEM} [/INST]</s>\n${historyText}\n[INST] ${message} [/INST]`;

      const { data } = await axios.post(
        "https://api-inference.huggingface.co/models/mistralai/Mistral-7B-Instruct-v0.2",
        {
          inputs: prompt,
          parameters: { max_new_tokens: 300, temperature: 0.7, top_p: 0.95, return_full_text: false },
        },
        {
          headers: { Authorization: `Bearer ${hfKey}`, "Content-Type": "application/json" },
          timeout: 25000,
        }
      );

      const text = Array.isArray(data) && data[0]?.generated_text
        ? data[0].generated_text.trim()
        : null;
      if (text) return { reply: text, model: "HuggingFace Mistral-7B" };
    } catch (err) {
      console.warn("HuggingFace error:", err.message);
    }
  }

  // ── 4. Final fallback: rule-based ─────────────────────────────────────────
  return { reply: ruleBasedResponse(message), model: "Rule-based" };
};

const ruleBasedResponse = (msg) => {
  const m = msg.toLowerCase();
  if (/pest|कीट|insect|bug|aphid|locust/.test(m))
    return "🌿 **Pest Control:**\nNeem oil 5ml/L paani mein milao aur spray karo. Zyada infestation ke liye:\n• Imidacloprid 0.5ml/L (sucking pests)\n• Chlorpyrifos 2ml/L (soil pests)\n\nHelpline: 1800-180-1551";
  if (/soil|mitti|मिट्टी|ph|clay|sandy/.test(m))
    return "🌱 **Soil Management:**\n• pH 6.0–7.5 most crops ke liye ideal\n• pH badhane: Chuna (lime) 2 quintal/acre\n• pH ghatane: Sulphur 8 kg/acre\n• Soil test: Rs.100-500 at local lab";
  if (/water|irrigat|sinchai|drip|sprinkler/.test(m))
    return "💧 **Smart Irrigation:**\n• Drip: 40-50% paani bachao\n• Best time: Subah 5-7 baje\n• Soil moisture check: Finger test (2 inch deep)\n• ET0 based scheduling for precision";
  if (/fertilizer|khad|खाद|urea|npk|dap/.test(m))
    return "🌾 **NPK Guide:**\n• DAP: 50 kg/acre baai pe\n• Urea: 25 kg/acre 2-3 baar\n• MOP: 25 kg/acre\n• Soil test zaroor karwao\n• Nano urea: Half dose, better results";
  if (/price|mandi|bhav|sell|rate|market/.test(m))
    return "📊 **Market Tips (FasalNiti DDI):**\n• eNAM: enam.gov.in pe live prices\n• AGMARKNET: agmarknet.nic.in\n• FasalNiti Harvest Planner: sell/store/dehydrate decision\n• FPO join karo: 15-20% better prices";
  if (/planting|sowing|seed|kharif|rabi/.test(m))
    return "🌱 **Planting Decision (FasalNiti PDE):**\n• FasalNiti Planting Advisor use karo\n• PDI score dekhkar decision lo\n• Kharif: June-July, Rabi: Oct-Nov\n• Soil test + price forecast combined decision";
  if (/disease|blight|rust|wilt|rot|fungal|बीमारी/.test(m))
    return "🔬 **Disease Management:**\n• Photo upload karke Disease Detect feature use karo\n• Fungal: Mancozeb 2.5g/L\n• Bacterial: Copper oxychloride 3g/L\n• Viral: Imidacloprid for vector control\n• FasalNiti DDE signal automatically triggers";
  if (/scheme|yojana|subsidy|pm.kisan|insurance|loan/.test(m))
    return "🏛️ **Government Schemes:**\n• PM-KISAN: ₹6000/saal (pmkisan.gov.in)\n• Fasal Bima: Crop insurance\n• KCC: 4% interest loan\n• PM-KUSUM: Solar pump subsidy\n• eNAM: Free market registration\n\nHelpline: 1800-180-1551";
  if (/hello|hi|namaste|नमस्ते|kisan|farmer/.test(m))
    return "🙏 **Namaste Kisan Bhai!**\n\nMain FasalNiti AI hoon — aapka price-aware farming advisor.\n\n🌱 Planting Advisor — PDI se best crop chuno\n🌾 Harvest Planner — kab becho, kab rakho\n🔬 Disease Detection — photo se diagnosis\n\nKya madad chahiye? Pucho kuch bhi! 🌾";
  return "🌾 Aapka sawaal samajh aa gaya. Thodi detail denge to better advice de sakta hoon:\n• Kaun si fasal hai?\n• Kya problem ho rahi hai?\n• Aapka state/location?\n\n💡 **Tip:** FasalNiti ka Planting Advisor aur Harvest Planner zaroor use karein — price-aware decisions ke liye!\n\nHelpline: 1800-180-1551";
};

module.exports = { getChatbotResponse };