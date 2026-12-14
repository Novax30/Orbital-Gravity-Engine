// A deliberately simple climate and life model, based on real physics where it can be.
const STAGES = [
    { name: 'No life yet', at: 0 },
    { name: 'Simple cells', at: 15 },
    { name: 'Ocean plants', at: 40 },
    { name: 'Life on land', at: 70 },
    { name: 'Forests', at: 100 },
];

// distance in Earth-Sun distances, air in Earth atmospheres, water as a fraction of the surface
function climate({ distance, air, water }) {
    const sunlight = 1 / (distance * distance);
    const greenhouse = 33 * Math.pow(air, 0.7);
    let temp = 288, albedo = 0.3;
    for (let i = 0; i < 40; i++) {                        // ice reflects light, which cools further
        const ice = water * Math.min(1, Math.max(0, (288 - temp) / 45));
        albedo = 0.3 + 0.3 * ice;
        // air traps a share of the heat that arrives, so with no sunlight there is nothing to trap
        const next = Math.max(3, 278.6 * Math.pow(sunlight * (1 - albedo), 0.25) * (1 + greenhouse / 255));
        temp += (next - temp) * 0.5;
    }
    const boil = air > 0.006 ? 1 / (1 / 373.15 - Math.log(air) / 4890) : 0;   // boiling point at this pressure
    const boiled = air <= 0.006 || temp > boil;
    const liquid = !boiled && temp > 263 && water > 0.02;

    let problem = '';
    if (temp > 700) problem = 'The surface is melting. Move away from the star.';
    else if (air < 0.3) problem = 'The air is too thin. Add air.';
    else if (water < 0.1) problem = 'Too dry. Add water.';
    else if (boiled) problem = 'The oceans are boiling away. Cool the planet.';
    else if (temp < 273) problem = 'Too cold. Move closer to the star or thicken the air.';
    else if (temp > 318) problem = 'Too hot. Move further out or thin the air.';
    else if (water > 0.95) problem = 'No land at all. Life can start but cannot move ashore.';
    else if (air > 2.5) problem = 'The air is crushing. Thin it.';

    const habitable = temp >= 273 && temp <= 318 && air >= 0.3 && air <= 2.5 && water >= 0.1 && liquid;
    const cap = water > 0.95 ? 55 : 100;
    const cloud = boiled && temp < 700 && water > 0.02 ? 1.5 : Math.min(1.25, water * 1.5) * Math.min(1, air) * (temp < 250 ? 0.35 : 1);
    return { temp, boiled, liquid, habitable, problem, cap, cloud, days: 365.25 * Math.pow(distance, 1.5) };
}
if (typeof module !== 'undefined') module.exports = { climate, STAGES };
