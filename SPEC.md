# Saldering Transitie Calculator - Specificatie

## Doel

Een TypeScript module die de jaarkosten berekent voor prosumers (klanten met zonnepanelen) tijdens het transitiejaar 2026, waarin salderen gefaseerd wordt afgeschaft volgens de Essent/E.ON methodiek.

## Installatie & Uitvoeren

```bash
npm install
npx ts-node src/index.ts
```

## Input

```typescript
interface CalculatorInput {
  leveringNormaal: number;      // kWh per jaar
  leveringDal: number;          // kWh per jaar
  terugleveringNormaal: number; // kWh per jaar
  terugleveringDal: number;     // kWh per jaar
  startdatum: string;           // ISO date, bijv. "2026-03-01"
}
```

## Output

```typescript
interface CalculatorOutput {
  input: CalculatorInput;
  fracties: {
    leveringNormaal2026: number;
    leveringDal2026: number;
    terugleveringNormaal2026: number;
    terugleveringDal2026: number;
  };
  volumes: {
    leveringNormaal2026: number;
    leveringNormaal2027: number;
    leveringDal2026: number;
    leveringDal2027: number;
    terugleveringNormaal2026: number;
    terugleveringNormaal2027: number;
    terugleveringDal2026: number;
    terugleveringDal2027: number;
    // Na saldering
    leveringNormaal2026Gesaldeerd: number;
    leveringDal2026Gesaldeerd: number;
    nettoTeruglevering2026: number;
    aantalDagen2026: number;
  };
  kosten: {
    variabelLeveringNormaal: number;
    variabelLeveringDal: number;
    nettoTerugleververgoeding2026: number;
    terugleververgoeding2027: number;
    terugleverkosten2026: number;
    terugleverkosten2027: number;
    energiebelasting: number;
  };
  totaal: number;
}
```

## Rekenlogica

### Stap 1: Fracties ophalen

Lees uit `data/fracties.json` de fracties voor de opgegeven startdatum. De fracties bepalen welk deel van het jaarverbruik in 2026 valt en welk deel in 2027.

```typescript
const fractie = fracties[startdatum];
// fractie.leveringNormaal = bijv. 0.772765 voor 1 maart 2026
```

### Stap 2: Volume verdeling 2026/2027

```typescript
leveringNormaal2026 = input.leveringNormaal * fractie.leveringNormaal;
leveringNormaal2027 = input.leveringNormaal * (1 - fractie.leveringNormaal);

leveringDal2026 = input.leveringDal * fractie.leveringDal;
leveringDal2027 = input.leveringDal * (1 - fractie.leveringDal);

terugleveringNormaal2026 = input.terugleveringNormaal * fractie.terugleveringNormaal;
terugleveringNormaal2027 = input.terugleveringNormaal * (1 - fractie.terugleveringNormaal);

terugleveringDal2026 = input.terugleveringDal * fractie.terugleveringDal;
terugleveringDal2027 = input.terugleveringDal * (1 - fractie.terugleveringDal);
```

### Stap 3: Saldering (alleen 2026 volumes)

De Essent salderingsmethodiek:
1. Eerst teruglevering wegstrepen tegen Levering Normaal
2. Eventueel resterende teruglevering wegstrepen tegen Levering Dal
3. Check of er Netto Teruglevering is (TL > LV)

```typescript
const totalLevering2026 = leveringNormaal2026 + leveringDal2026;
const totalTeruglevering2026 = terugleveringNormaal2026 + terugleveringDal2026;

let nettoTeruglevering2026 = 0;
let leveringNormaal2026Gesaldeerd = leveringNormaal2026;
let leveringDal2026Gesaldeerd = leveringDal2026;

if (totalTeruglevering2026 > totalLevering2026) {
  // Netto Teruglevering situatie
  nettoTeruglevering2026 = totalTeruglevering2026 - totalLevering2026;
  leveringNormaal2026Gesaldeerd = 0;
  leveringDal2026Gesaldeerd = 0;
} else {
  // Normale saldering: TL eerst tegen Normaal, dan tegen Dal
  let teSalderen = totalTeruglevering2026;
  
  // Salderen tegen Normaal
  const salderingNormaal = Math.min(teSalderen, leveringNormaal2026);
  leveringNormaal2026Gesaldeerd = leveringNormaal2026 - salderingNormaal;
  teSalderen -= salderingNormaal;
  
  // Rest salderen tegen Dal
  const salderingDal = Math.min(teSalderen, leveringDal2026);
  leveringDal2026Gesaldeerd = leveringDal2026 - salderingDal;
}
```

### Stap 4: Aantal dagen 2026 berekenen

```typescript
const startDate = new Date(startdatum);
const endDate = new Date('2027-01-01');
const aantalDagen2026 = Math.round((endDate - startDate) / (1000 * 60 * 60 * 24));
```

### Stap 5: Staffel bepalen voor terugleverkosten 2026

Lees uit `data/staffel.json`. Zoek de staffel op basis van het TOTALE jaarinvoedingsvolume (teruglevering normaal + dal).

```typescript
const totaalTeruglevering = input.terugleveringNormaal + input.terugleveringDal;

// Vind de juiste staffel
const staffelEntry = staffel.find(s => totaalTeruglevering <= s.maxKwh);
const dagTarief = staffelEntry.perDagInclBtw;
```

### Stap 6: Kosten berekenen

Lees tarieven uit `data/tarieven.json`.

```typescript
// Volumes afronden op hele kWh
const lvNormaalTotaal = Math.round(leveringNormaal2026Gesaldeerd + leveringNormaal2027);
const lvDalTotaal = Math.round(leveringDal2026Gesaldeerd + leveringDal2027);
const tlv2027 = Math.round(terugleveringNormaal2027 + terugleveringDal2027);

// Variabele leveringskosten
const variabelLeveringNormaal = round2(lvNormaalTotaal * tarieven.variabelLeveringNormaal.inclBtw);
const variabelLeveringDal = round2(lvDalTotaal * tarieven.variabelLeveringDal.inclBtw);

// Netto terugleververgoeding 2026 (alleen bij NTL situatie)
const nettoTerugleververgoeding2026 = round2(nettoTeruglevering2026 * tarieven.nettoTerugleververgoeding2026.inclBtw);

// Terugleververgoeding 2027 (vergoeding = negatief bedrag)
const terugleververgoeding2027 = round2(tlv2027 * tarieven.terugleververgoeding2027.inclBtw);

// Terugleverkosten 2026 (staffel per dag)
const terugleverkosten2026 = round2(aantalDagen2026 * dagTarief);

// Terugleverkosten 2027 (per kWh)
const terugleverkosten2027 = round2(tlv2027 * tarieven.terugleverkosten2027.inclBtw);

// Energiebelasting (over totaal leveringsvolume)
const totaalLevering = lvNormaalTotaal + lvDalTotaal;
const energiebelasting = round2(totaalLevering * tarieven.energiebelasting.zone1.inclBtw);
```

### Stap 7: Totaal

```typescript
const totaal = variabelLeveringNormaal 
  + variabelLeveringDal 
  + nettoTerugleververgoeding2026
  + terugleververgoeding2027 
  + terugleverkosten2026 
  + terugleverkosten2027 
  + energiebelasting;
```

## Helper functies

```typescript
// Afronden op 2 decimalen
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
```

## Testcase

Gebruik deze input om te valideren:

```typescript
const testInput = {
  leveringNormaal: 2000,
  leveringDal: 0,
  terugleveringNormaal: 1000,
  terugleveringDal: 0,
  startdatum: "2026-03-01"
};
```

Verwachte output:
- Fractie LV Normaal 2026: 0.772765
- Fractie TL Normaal 2026: 0.954161
- LV Normaal 2026 gesaldeerd: 591.37 kWh
- LV Normaal 2027: 454.47 kWh
- TL 2027: 46 kWh
- Variabel Levering Normaal: €164.54
- Terugleververgoeding 2027: -€2.99
- Terugleverkosten 2026: €95.31 (306 dagen × €0.31148)
- Terugleverkosten 2027: €2.88
- Energiebelasting: €128.51
- **Totaal: €388.25**

## Projectstructuur

```
saldering-calculator/
├── src/
│   ├── index.ts          # Entry point met voorbeeld
│   ├── calculator.ts     # Hoofd rekenlogica
│   └── types.ts          # TypeScript interfaces
├── data/
│   ├── fracties.json     # Dagelijkse fracties 2026
│   ├── staffel.json      # Terugleverkosten staffel
│   └── tarieven.json     # Tarieven
├── package.json
└── tsconfig.json
```

## Package.json dependencies

```json
{
  "devDependencies": {
    "typescript": "^5.0.0",
    "ts-node": "^10.9.0",
    "@types/node": "^20.0.0"
  }
}
```
