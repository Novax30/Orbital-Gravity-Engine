// A small model of which creatures a planet's air allows. Deliberately simple.
// What matters for animals is the pressure of oxygen, not its share of the air:
// air thickness (in Earth atmospheres) × oxygen share. Earth today is 1 × 0.21 = 0.21 atm.
const oxygenPressure = p => p.air * (p.o2 === undefined ? 0.21 : p.o2);

// Real anchors: wildfires spread poorly below about 15% oxygen at sea level and become very hard to stop
// well above 25%. Earth's air reached an estimated 30 to 35% about 300 million years ago, when
// dragonfly-like insects had wingspans near 70 cm and millipede-like Arthropleura grew to about 2.5 m.
// Breathing oxygen above roughly 0.5 atm is harmful to animals. The thresholds below are a model, not exact science.
const FIRE_AT = 0.35, POISON_AT = 0.5, THIN_BELOW = 0.1;

const SPECIES = [
    { name: 'Microbial mats',      life: 15,  min: 0,    max: 9,         note: 'Simple cells. On Earth they lived for billions of years with almost no oxygen.' },
    { name: 'Algae and kelp',      life: 40,  min: 0,    max: POISON_AT, note: 'Ocean plants. They make oxygen as they grow.' },
    { name: 'Land plants and insects', life: 70, min: THIN_BELOW, max: POISON_AT, note: 'Life ashore needs enough oxygen to breathe.' },
    { name: 'Giant dragonflies',   life: 70,  min: 0.30, max: POISON_AT, note: 'Insects breathe through tubes, so rich air lets their bodies grow large.' },
    { name: 'Giant millipedes',    life: 70,  min: 0.30, max: POISON_AT, note: 'Like Earth\u2019s Arthropleura, up to about 2.5 m long.' },
    { name: 'Forests',             life: 100, min: THIN_BELOW, max: FIRE_AT, note: 'Forests thrive unless the air is so rich that fires burn them down.' },
    { name: 'Large animals',       life: 100, min: 0.16, max: 0.30,      note: 'Big warm-blooded animals do best in air like Earth\u2019s today.' },
];

// The most life the air allows, as a share of the life bar
function oxygenCap(p) {
    const o = oxygenPressure(p);
    if (o > POISON_AT) return 40;       // too much oxygen harms cells
    if (o > FIRE_AT) return 70;         // wildfires burn forests faster than they grow
    if (o < THIN_BELOW) return 55;      // too little oxygen to live on land
    return 100;
}

// What the species panel shows: one row per species with a status and a reason
function speciesFor(p) {
    const o = oxygenPressure(p);
    return SPECIES.map(s => {
        let state = 'living', why = s.note;
        if (p.life < s.life) { state = 'waiting'; why = 'Waits for life to grow further.'; }
        else if (o < s.min) { state = 'blocked'; why = 'Not enough oxygen.'; }
        else if (o > s.max) { state = 'blocked'; why = o > POISON_AT ? 'So much oxygen is poisonous.' : 'Too much oxygen. Fires wipe it out.'; }
        return { name: s.name, state, why };
    });
}

// A short sentence on how the oxygen is affecting this world
function oxygenNote(p) {
    const o = oxygenPressure(p);
    if (o > POISON_AT) return 'Oxygen is so rich it is poisonous. Life struggles.';
    if (o > FIRE_AT) return 'Wildfires rage. Forests burn faster than they can grow.';
    if (o >= 0.30) return 'Oxygen is rich. Insects can grow huge, and fires are frequent.';
    if (o < THIN_BELOW) return 'Too little oxygen for life on land.';
    if (o < 0.15) return 'Thin oxygen. Fires are rare, but large animals struggle.';
    return 'Oxygen is much like Earth\u2019s today.';
}

if (typeof module !== 'undefined') module.exports = { oxygenPressure, oxygenCap, speciesFor, oxygenNote, FIRE_AT, POISON_AT };
