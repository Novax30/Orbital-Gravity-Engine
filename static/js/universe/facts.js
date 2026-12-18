// Matters of fact. `real` is established science (checked to 2026); `here` says what this model does.
const FACTS = {
    welcome: { title: 'Your universe', real: [
        'Four numbers and laws on the left shape everything you see. In the real universe, as far as we have measured, you cannot change them.',
        'Ordinary matter is only about 5% of the universe. Dark matter is about 27% and dark energy about 68%.'],
        here: 'Change a law, or pick something to add, and click in space. Each particle stands for millions of stars.' },
    gravity: { title: 'Gravity', real: [
        'Every mass pulls on every other. The strength is G = 6.674 × 10⁻¹¹ N m²/kg².',
        'G is one of the hardest constants to measure, because gravity is so weak.'],
        here: 'Gravity is Newton’s, as is usual for galaxy models. New stars start out balanced for our gravity, so any change shows.' },
    dark: { title: 'Dark matter', real: [
        'In the 1970s Vera Rubin and Kent Ford found that the outer stars of galaxies orbit far too fast for the matter we can see.',
        'Something unseen holds them. It has never been caught directly, and nobody knows what it is made of.'],
        here: 'Tick “Show dark matter” to see it as a violet mist. Set it to zero and watch the outer stars drift away.' },
    lambda: { title: 'Dark energy', real: [
        'In 1998 astronomers found that the expansion of the universe is speeding up. That work won the 2011 Nobel Prize.',
        'It is far too weak to pull a galaxy apart. It acts between clusters of galaxies. Recent DESI survey results hint it may change over time, which is not settled.'],
        here: 'At its real strength you will see nothing. Turn it up a hundred thousand times to feel it.' },
    light: { title: 'Speed of light', real: [
        'Light in empty space travels at exactly 299,792,458 metres per second. Nothing with mass can reach it.',
        'If you must go faster than light to escape a place, that place is a black hole. For the Sun squeezed that small, the edge would be 3 km from the centre.'],
        here: 'A what-if. Slow light and stars cannot outrun it, their light reddens, then cannot escape. At zero, time stops. Nobody knows what a universe with other constants would really be like.' },
    hole: { title: 'Black hole', real: [
        'The black hole in galaxy M87 holds 6.5 billion Suns. It was the first ever imaged, in 2019. The one in our Milky Way holds about 4 million.',
        'From far away a black hole pulls like any other mass. Only what crosses its horizon is lost.'],
        here: 'You drop one of 6.5 billion Suns. Its real horizon is a speck at this scale, so the swallowing circle is drawn about 800 light-years wide.' },
    anti: { title: 'Antimatter', real: [
        'Antimatter has the same mass as matter and the opposite charge. When they meet, both turn into energy. One gram of each gives about as much as 43,000 tonnes of TNT.',
        'CERN showed in 2023 that antihydrogen falls down, not up. Why the universe is made of matter and not antimatter is still unsolved.'],
        here: 'The violet cloud destroys ordinary matter it touches and passes through dark matter. A real cloud that size does not exist.' },
    galaxy: { title: 'Galaxies', real: [
        'When galaxies collide, their stars almost never hit each other, because the gaps between them are so vast.',
        'The Milky Way and Andromeda may merge in the next 10 billion years. Recent work puts the chance at about half.'],
        here: 'Spiral arms and dust lanes are drawn as a slowly turning wave, a standard explanation of arms. The simulation does not form them itself. There is room for three galaxies.' },
    giant: { title: 'Giant star', real: [
        'A star of 10 Suns burns its fuel thousands of times faster than the Sun and lives only about 30 million years.',
        'It ends as a supernova and leaves a neutron star or a black hole. The Sun will live about 10 billion years.'],
        here: 'One star changes nothing in a galaxy’s gravity. Watch it blaze, then explode after 30 million years.' },
    young: { title: 'A young universe', real: [
        'Our universe is about 13.8 billion years old. The oldest light we see left when it was 380,000 years old.',
        'Small ripples in almost-even matter grew under gravity into a web of galaxies, with dark matter as its frame.'],
        here: 'A toy model: a small expanding ball with ripples. Size and clock are not to scale. Try it with dark matter off, or gravity up.' },
};
