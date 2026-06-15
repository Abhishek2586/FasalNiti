// services/cropSuitability.service.js
// Extracted from crop.controller.js — shared between PDE and direct crop recommendation.
// This is the existing rule-based RF-proxy scoring, modularised for reuse.

const CROP_RULES = [
  { crop:"rice",       n:[80,120],p:[30,60], k:[30,60],  temp:[22,35],hum:[70,95],ph:[5.0,7.0],rain:[150,300] },
  { crop:"wheat",      n:[60,100],p:[40,80], k:[40,80],  temp:[10,25],hum:[40,70],ph:[6.0,7.5],rain:[50,150]  },
  { crop:"maize",      n:[60,100],p:[40,70], k:[40,70],  temp:[18,35],hum:[50,80],ph:[5.5,7.5],rain:[80,180]  },
  { crop:"soybean",    n:[20,50], p:[50,90], k:[30,60],  temp:[20,30],hum:[60,80],ph:[6.0,7.0],rain:[70,150]  },
  { crop:"cotton",     n:[80,130],p:[30,60], k:[40,70],  temp:[25,40],hum:[50,75],ph:[6.0,8.0],rain:[60,120]  },
  { crop:"sugarcane",  n:[100,150],p:[40,80],k:[80,120], temp:[20,35],hum:[65,85],ph:[6.0,7.5],rain:[150,250] },
  { crop:"mustard",    n:[40,80], p:[20,50], k:[20,40],  temp:[8,25], hum:[40,65],ph:[6.0,7.5],rain:[30,80]   },
  { crop:"chickpea",   n:[20,40], p:[40,70], k:[20,40],  temp:[10,30],hum:[30,60],ph:[6.0,8.0],rain:[30,90]   },
  { crop:"groundnut",  n:[20,40], p:[40,70], k:[60,100], temp:[25,35],hum:[50,75],ph:[5.5,7.0],rain:[60,150]  },
  { crop:"potato",     n:[100,150],p:[50,90],k:[100,150],temp:[10,25],hum:[70,90],ph:[5.0,6.5],rain:[75,150]  },
  { crop:"tomato",     n:[80,120],p:[40,80], k:[60,100], temp:[20,30],hum:[60,80],ph:[5.5,7.0],rain:[50,120]  },
  { crop:"onion",      n:[60,100],p:[30,60], k:[60,100], temp:[13,35],hum:[50,70],ph:[6.0,7.5],rain:[35,100]  },
  { crop:"lentil",     n:[20,40], p:[30,60], k:[20,40],  temp:[10,25],hum:[40,65],ph:[6.5,8.0],rain:[25,75]   },
  { crop:"bajra",      n:[40,80], p:[20,40], k:[20,40],  temp:[25,38],hum:[40,70],ph:[5.5,8.0],rain:[40,100]  },
  { crop:"banana",     n:[100,150],p:[30,60],k:[100,200],temp:[24,35],hum:[70,90],ph:[5.5,7.0],rain:[150,250] },
];

const inRange = (v, [lo, hi]) => v >= lo && v <= hi;

const ruleScore = ({ N, P, K, ph, rain, temp, hum }) =>
  CROP_RULES.map((r) => {
    let s = 0;
    if (inRange(N,    r.n))    s++;
    if (inRange(P,    r.p))    s++;
    if (inRange(K,    r.k))    s++;
    if (temp != null && inRange(temp, r.temp)) s++;
    if (hum  != null && inRange(hum,  r.hum))  s++;
    if (inRange(ph,   r.ph))   s++;
    if (inRange(rain, r.rain)) s++;
    const total = temp != null ? 7 : 5;
    return { crop: r.crop, score: s, maxScore: total, confidence: `${Math.round((s / total) * 100)}%` };
  }).sort((a, b) => b.score - a.score);

module.exports = { ruleScore, CROP_RULES };
