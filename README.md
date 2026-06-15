# FasalNiti — A Price-Aware Decision Framework

FasalNiti is a unified agricultural decision framework that helps farmers make the two most critical choices in their season: **what to plant** and **what to do with the harvest**. 

Instead of relying on trailing indicators (last year's prices), FasalNiti uses dual-horizon price forecasting, crop decay economics, and agronomic models to calculate forward-looking recommendations via a Generalized Agricultural Decision Index (GADI).

---

## 🏛️ Architecture Overview

The system consists of three main components:

1. **Frontend (`src/`)**: A responsive React/Vite web app. Delivers the Planting Advisor (PDE) and Harvest Planner (DDE) tools, alongside multilingual voice explanations.
2. **Backend (`server/`)**: A Node.js/Express API. Handles routing, authentication, MongoDB connections, external APIs (OpenWeather, Groq), and caching.
3. **ML Microservice (`ml-service/`)**: A Python/FastAPI service. Runs computationally heavy tasks: Prophet for price forecasting, Synthetic Benchmarking, and GADI weight calibration.

---

## 📁 Complete Directory Structure

```text
fasalniti/
├── src/                     # React frontend (Vite)
│   ├── api/                 # API client (agriBackend.js, config.js)
│   ├── components/          # Reusable UI components
│   ├── pages/               # Main feature pages (PlantingAdvisorPage, HarvestPlannerPage, etc.)
│   └── context/             # App global state
│
├── server/                  # Node/Express backend
│   ├── controllers/         # Request handlers (planting, harvest, disease, weather, etc.)
│   ├── services/            # Business logic (gadi.service, priceIntelligence.service)
│   ├── models/              # MongoDB schemas
│   └── app.js / server.js   # Server entry points
│
├── ml-service/              # Python FastAPI ML Microservice
│   ├── app.py               # FastAPI entry point
│   ├── requirements.txt     # Python dependencies (Prophet, scikit-learn, etc.)
│   └── training/            # Scripts for synthetic benchmarks and calibration
│
├── data/                    # Storage for ML datasets
│   ├── raw/                 # Raw downloaded CSVs (prices, weather)
│   ├── processed/           # Cleaned and normalized datasets
│   └── synthetic/           # Generated synthetic benchmark scenarios
│
├── notebooks/               # Jupyter notebooks for EDA and model ablation studies
│
└── docs/                    # Hackathon deliverables
    ├── paper/               # IEEE format research paper drafts
    ├── ppt/                 # Pitch deck / presentation
    └── architecture-diagrams/ # System and flow diagrams
```

---

## 🚀 Quick Start Guide

You will need three terminal windows to run the complete FasalNiti stack.

### 1. Start the Node Backend (Port 5000)

```bash
cd server
npm install

# Make sure you have a .env file configured (see below)
node server.js
```
*Note: If MongoDB is not running, the server gracefully falls back to using mock data for market prices and disables caching.*

### 2. Start the Frontend (Port 3000)

```bash
# From the project root
npm install
npm run dev
```

### 3. Start the ML Microservice (Port 8000)

```bash
cd ml-service
pip install -r requirements.txt
uvicorn app:app --reload --port 8000
```

---

## 🔑 Environment Variables (`server/.env`)

Ensure the following variables are set in your `server/.env` file:

```env
PORT=5000
NODE_ENV=development
MONGO_URI=mongodb://localhost:27017/agri_advisor
FRONTEND_URL=http://localhost:3000
JWT_SECRET=your_jwt_secret

# FasalNiti ML Service connection
ML_SERVICE_URL=http://localhost:8000

# External AI / Data APIs
GROQ_API_KEY=your_groq_api_key                # Used for Disease Severity & Chatbot
OPENWEATHER_API_KEY=your_openweather_key      # Live weather fetching
HUGGINGFACE_API_KEY=your_huggingface_key      # Fallback AI models
GEMINI_API_KEY=your_gemini_key                # Alternative fallback Chatbot
```

---

## 🌐 Core API Map

| Feature | Endpoint | Engine / Logic |
|---|---|---|
| **Planting Plan** | `POST /api/planting-plan` | **PDE Engine** – Computes PDI (Planting Decision Index) based on soil, expected yield, and seasonal price forecast. |
| **Harvest Plan** | `POST /api/harvest-plan` | **DDE Engine** – Computes DDI for disposal (sell/store/dehydrate) using short-horizon price forecast, decay curves, and processing costs. |
| **Price Forecast**| `GET /api/harvest-plan/price-forecast` | Calls the ML Microservice (Prophet) or falls back to seasonal-naive baseline. |
| **Disease Detect**| `POST /api/disease` | Groq Vision (llama-4-scout). Generates a disease classification and a **severity score** that dynamically re-ranks DDE actions. |
| **Chatbot** | `POST /api/chat` | Groq Llama-3.3-70b (primary) with fallback to Gemini/HuggingFace. Translates to 9 regional Indian languages. |
| **Weather** | `GET /api/weather` | OpenWeather API with automated agricultural basic insights and AI advice. |
| **Market** | `GET /api/market` | Retrieves historical and current mandi prices. |

---

## 🔬 Synthetic Benchmarking & Calibration

The project includes a robust benchmarking tool to calculate oracle-regret and prove the economic validity of the DDE engine. To run the benchmark simulation and generate scenarios:

```bash
cd ml-service
python training/synthetic_benchmark.py --scenarios 300 --output ../data/synthetic
```
