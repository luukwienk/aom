import { createServer } from "http";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import path from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const fracties = JSON.parse(readFileSync(path.join(__dirname, "fracties.json"), "utf8"));
const staffel = JSON.parse(readFileSync(path.join(__dirname, "staffel.json"), "utf8"));
const tarieven = JSON.parse(readFileSync(path.join(__dirname, "tarieven.json"), "utf8"));
const INDEX_HTML = readFileSync(path.join(__dirname, "index.html"), "utf8");

const PORT = 3000;
const MAX_BODY = 1_000_000; // 1 MB
const EXAMPLE_INPUT = {
  leveringNormaal: 2000,
  leveringDal: 0,
  terugleveringNormaal: 1000,
  terugleveringDal: 0,
  startdatum: "2026-03-01",
};

function round2(value) {
  return Math.round(value * 100) / 100;
}

function validateNumber(value, name) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Invalid ${name}: expected a finite number`);
  }
}

function getFractie(startdatum) {
  const fractie = fracties[startdatum];
  if (!fractie) {
    const dates = Object.keys(fracties).sort();
    const min = dates[0];
    const max = dates[dates.length - 1];
    throw new Error(
      `Unknown startdatum '${startdatum}'. Available range: ${min} to ${max}`
    );
  }
  return fractie;
}

function getStaffelEntry(totaalTeruglevering) {
  const entry = staffel.find((s) => totaalTeruglevering <= s.maxKwh);
  return entry || staffel[staffel.length - 1];
}

function calculate(input) {
  if (!input || typeof input !== "object") {
    throw new Error("Invalid body: expected a JSON object");
  }

  validateNumber(input.leveringNormaal, "leveringNormaal");
  validateNumber(input.leveringDal, "leveringDal");
  validateNumber(input.terugleveringNormaal, "terugleveringNormaal");
  validateNumber(input.terugleveringDal, "terugleveringDal");

  if (typeof input.startdatum !== "string" || input.startdatum.length === 0) {
    throw new Error("Invalid startdatum: expected a non-empty ISO date string");
  }

  const fractie = getFractie(input.startdatum);

  const leveringNormaal2026 = input.leveringNormaal * fractie.leveringNormaal;
  const leveringNormaal2027 = input.leveringNormaal * (1 - fractie.leveringNormaal);

  const leveringDal2026 = input.leveringDal * fractie.leveringDal;
  const leveringDal2027 = input.leveringDal * (1 - fractie.leveringDal);

  const terugleveringNormaal2026 =
    input.terugleveringNormaal * fractie.terugleveringNormaal;
  const terugleveringNormaal2027 =
    input.terugleveringNormaal * (1 - fractie.terugleveringNormaal);

  const terugleveringDal2026 = input.terugleveringDal * fractie.terugleveringDal;
  const terugleveringDal2027 =
    input.terugleveringDal * (1 - fractie.terugleveringDal);

  const totalLevering2026 = leveringNormaal2026 + leveringDal2026;
  const totalTeruglevering2026 = terugleveringNormaal2026 + terugleveringDal2026;

  let nettoTeruglevering2026 = 0;
  let leveringNormaal2026Gesaldeerd = leveringNormaal2026;
  let leveringDal2026Gesaldeerd = leveringDal2026;

  if (totalTeruglevering2026 > totalLevering2026) {
    nettoTeruglevering2026 = totalTeruglevering2026 - totalLevering2026;
    leveringNormaal2026Gesaldeerd = 0;
    leveringDal2026Gesaldeerd = 0;
  } else {
    let teSalderen = totalTeruglevering2026;

    const salderingNormaal = Math.min(teSalderen, leveringNormaal2026);
    leveringNormaal2026Gesaldeerd = leveringNormaal2026 - salderingNormaal;
    teSalderen -= salderingNormaal;

    const salderingDal = Math.min(teSalderen, leveringDal2026);
    leveringDal2026Gesaldeerd = leveringDal2026 - salderingDal;
  }

  const startDate = new Date(input.startdatum);
  if (Number.isNaN(startDate.getTime())) {
    throw new Error(`Invalid startdatum: '${input.startdatum}'`);
  }
  const endDate = new Date("2027-01-01");
  const msPerDay = 24 * 60 * 60 * 1000;
  const aantalDagen2026 = Math.round((endDate - startDate) / msPerDay);
  if (aantalDagen2026 < 0) {
    throw new Error("Invalid startdatum: must be before 2027-01-01");
  }

  const totaalTeruglevering = input.terugleveringNormaal + input.terugleveringDal;
  const staffelEntry = getStaffelEntry(totaalTeruglevering);
  if (!staffelEntry) {
    throw new Error("No staffel entry found");
  }
  const dagTarief = staffelEntry.perDagInclBtw;
  const tarievenGebruikt = {
    variabelLeveringNormaal: tarieven.variabelLeveringNormaal.inclBtw,
    variabelLeveringDal: tarieven.variabelLeveringDal.inclBtw,
    nettoTerugleververgoeding2026: tarieven.nettoTerugleververgoeding2026.inclBtw,
    terugleververgoeding2027: tarieven.terugleververgoeding2027.inclBtw,
    terugleverkosten2026PerDag: dagTarief,
    terugleverkosten2027: tarieven.terugleverkosten2027.inclBtw,
    energiebelasting: tarieven.energiebelasting.zone1.inclBtw,
  };

  const lvNormaalTotaal = Math.round(leveringNormaal2026Gesaldeerd + leveringNormaal2027);
  const lvDalTotaal = Math.round(leveringDal2026Gesaldeerd + leveringDal2027);
  const tlv2027 = Math.round(terugleveringNormaal2027 + terugleveringDal2027);

  const variabelLeveringNormaal = round2(
    lvNormaalTotaal * tarieven.variabelLeveringNormaal.inclBtw
  );
  const variabelLeveringDal = round2(
    lvDalTotaal * tarieven.variabelLeveringDal.inclBtw
  );

  const nettoTerugleververgoeding2026 = round2(
    nettoTeruglevering2026 * tarieven.nettoTerugleververgoeding2026.inclBtw
  );

  const terugleververgoeding2027 = round2(
    tlv2027 * tarieven.terugleververgoeding2027.inclBtw
  );

  const terugleverkosten2026 = round2(aantalDagen2026 * dagTarief);

  const terugleverkosten2027 = round2(
    tlv2027 * tarieven.terugleverkosten2027.inclBtw
  );

  const totaalLevering = lvNormaalTotaal + lvDalTotaal;
  const energiebelasting = round2(
    totaalLevering * tarieven.energiebelasting.zone1.inclBtw
  );

  const totaal = round2(
    variabelLeveringNormaal +
      variabelLeveringDal +
      nettoTerugleververgoeding2026 +
      terugleververgoeding2027 +
      terugleverkosten2026 +
      terugleverkosten2027 +
      energiebelasting
  );

  return {
    input: {
      leveringNormaal: input.leveringNormaal,
      leveringDal: input.leveringDal,
      terugleveringNormaal: input.terugleveringNormaal,
      terugleveringDal: input.terugleveringDal,
      startdatum: input.startdatum,
    },
    fracties: {
      leveringNormaal2026: fractie.leveringNormaal,
      leveringDal2026: fractie.leveringDal,
      terugleveringNormaal2026: fractie.terugleveringNormaal,
      terugleveringDal2026: fractie.terugleveringDal,
    },
    volumes: {
      leveringNormaal2026,
      leveringNormaal2027,
      leveringDal2026,
      leveringDal2027,
      terugleveringNormaal2026,
      terugleveringNormaal2027,
      terugleveringDal2026,
      terugleveringDal2027,
      leveringNormaal2026Gesaldeerd,
      leveringDal2026Gesaldeerd,
      nettoTeruglevering2026,
      aantalDagen2026,
    },
    kosten: {
      variabelLeveringNormaal,
      variabelLeveringDal,
      nettoTerugleververgoeding2026,
      terugleververgoeding2027,
      terugleverkosten2026,
      terugleverkosten2027,
      energiebelasting,
    },
    tarievenGebruikt,
    totaal,
  };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > MAX_BODY) {
        req.destroy();
        reject(new Error("Request body too large"));
      }
    });
    req.on("end", () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

const server = createServer(async (req, res) => {
  setCors(res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === "GET" && (req.url === "/" || req.url === "/index.html")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(INDEX_HTML);
    return;
  }

  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (req.method === "GET" && req.url === "/example") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(EXAMPLE_INPUT));
    return;
  }

  if (req.method === "POST" && req.url === "/calculate") {
    try {
      const input = await readJsonBody(req);
      const output = calculate(input);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(output));
    } catch (err) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Not found" }));
});

server.listen(PORT, () => {
  console.log(`Saldering service listening on http://localhost:${PORT}`);
});
