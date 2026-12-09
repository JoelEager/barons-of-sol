/** Astronomy flavor for deed cards. Sources are kept for editors, not shown in UI. */

export interface DeedFlavorEntry {
  text: string;
  sourceUrl: string;
}

export const DEED_FLAVOR: Record<string, DeedFlavorEntry> = {
  Earth_Moon: {
    text: "The Moon is slowly drifting away from Earth at about 3.8 centimeters per year.",
    sourceUrl: "https://science.nasa.gov/moon/facts/",
  },
  Dock_Solar: {
    text: "Sunlight takes a little over eight minutes to reach Earth from the Sun.",
    sourceUrl: "https://science.nasa.gov/sun/facts/",
  },
  Mercury: {
    text: "A day on Mercury lasts about 59 Earth days, while its year is only 88 Earth days long.",
    sourceUrl: "https://science.nasa.gov/mercury/facts/",
  },
  Jupiter_Io: {
    text: "Io is the most volcanically active world in the solar system, with hundreds of erupting vents.",
    sourceUrl: "https://science.nasa.gov/jupiter/moons/io/",
  },
  Dock_Jupiter: {
    text: "Jupiter's Great Red Spot is a storm wider than Earth that has been watched for centuries.",
    sourceUrl: "https://science.nasa.gov/jupiter/facts/",
  },
  Jupiter_Elara: {
    text: "Elara is one of Jupiter's outer moons, following a distant and inclined orbit.",
    sourceUrl: "https://science.nasa.gov/jupiter/moons/",
  },
  Jupiter_Callisto: {
    text: "Callisto's ancient, crater-saturated surface may hide a subsurface ocean.",
    sourceUrl: "https://science.nasa.gov/jupiter/moons/callisto/",
  },
  Jupiter_Thebe: {
    text: "Thebe is a small inner moon of Jupiter discovered in images from the Voyager flybys.",
    sourceUrl: "https://science.nasa.gov/jupiter/moons/",
  },
  Jupiter_Metis: {
    text: "Metis orbits closer to Jupiter than any other known moon, circling in less than seven hours.",
    sourceUrl: "https://science.nasa.gov/jupiter/moons/",
  },
  Jupiter_Ganymede: {
    text: "Ganymede is the largest moon in the solar system, bigger than the planet Mercury.",
    sourceUrl: "https://science.nasa.gov/jupiter/moons/ganymede/",
  },
  Jupiter_Sinope: {
    text: "Sinope is a distant retrograde moon of Jupiter, orbiting opposite to the planet's spin.",
    sourceUrl: "https://science.nasa.gov/jupiter/moons/",
  },
  Uranus_Miranda: {
    text: "Miranda shows terraces and cliffs suggesting its icy crust was shattered and reassembled.",
    sourceUrl: "https://science.nasa.gov/uranus/moons/miranda/",
  },
  Dock_Uranus: {
    text: "Uranus rotates on its side, with its axis tilted by about 98 degrees.",
    sourceUrl: "https://science.nasa.gov/uranus/facts/",
  },
  Uranus_Umbriel: {
    text: "Umbriel is Uranus's darkest major moon, coated in ancient impact craters.",
    sourceUrl: "https://science.nasa.gov/uranus/moons/umbriel/",
  },
  Uranus_Oberon: {
    text: "Oberon is Uranus's second-largest moon and the farthest of its five big satellites.",
    sourceUrl: "https://science.nasa.gov/uranus/moons/oberon/",
  },
  Uranus_Puck: {
    text: "Puck was found in Voyager 2 images and is named for a sprite in Shakespeare's plays.",
    sourceUrl: "https://science.nasa.gov/uranus/moons/",
  },
  Lab_Uranus: {
    text: "Uranus shines pale blue-green because methane in its atmosphere absorbs red light.",
    sourceUrl: "https://science.nasa.gov/uranus/facts/",
  },
  Uranus_Ariel: {
    text: "Ariel has bright valleys and fault scarps that cut across older cratered terrain.",
    sourceUrl: "https://science.nasa.gov/uranus/moons/ariel/",
  },
  Pluto: {
    text: "Pluto has a thin atmosphere that grows when it nears the Sun and freezes away when it recedes.",
    sourceUrl: "https://science.nasa.gov/dwarf-planets/pluto/facts/",
  },
  Pluto_Charon: {
    text: "Charon is so large relative to Pluto that both bodies orbit a point in space between them.",
    sourceUrl: "https://science.nasa.gov/dwarf-planets/pluto/moons/charon/",
  },
  Mars_Phobos: {
    text: "Phobos spirals inward and may crash into Mars or break apart within tens of millions of years.",
    sourceUrl: "https://science.nasa.gov/mars/moons/phobos/",
  },
  Mars: {
    text: "Olympus Mons on Mars is the tallest volcano known in the solar system.",
    sourceUrl: "https://science.nasa.gov/mars/facts/",
  },
  Mars_Deimos: {
    text: "Deimos is a small, smoothly cratered moon that may be rich in carbon-based material.",
    sourceUrl: "https://science.nasa.gov/mars/moons/deimos/",
  },
  Lab_Venus: {
    text: "Venus spins backward compared with most planets, so the Sun rises in its west.",
    sourceUrl: "https://science.nasa.gov/venus/facts/",
  },
  Venus: {
    text: "Venus's thick carbon dioxide atmosphere traps heat in a runaway greenhouse effect.",
    sourceUrl: "https://science.nasa.gov/venus/facts/",
  },
  Saturn_Phoebe: {
    text: "Phoebe likely began as a captured object from the outer solar system.",
    sourceUrl: "https://science.nasa.gov/saturn/moons/phoebe/",
  },
  Saturn_Mimas: {
    text: "Mimas bears a giant crater, Herschel, that makes the moon resemble the Death Star.",
    sourceUrl: "https://science.nasa.gov/saturn/moons/mimas/",
  },
  Dock_Saturn: {
    text: "Saturn's rings are mostly countless icy particles, each orbiting like a tiny moonlet.",
    sourceUrl: "https://science.nasa.gov/saturn/facts/",
  },
  Saturn_Dione: {
    text: "Dione's trailing side is streaked with bright ice while its leading side stays darker.",
    sourceUrl: "https://science.nasa.gov/saturn/moons/dione/",
  },
  Saturn_Iapetus: {
    text: "Iapetus has one dark hemisphere and one bright one, giving it a two-tone appearance.",
    sourceUrl: "https://science.nasa.gov/saturn/moons/iapetus/",
  },
  Saturn_Rhea: {
    text: "Rhea is Saturn's second-largest moon and is heavily cratered on ancient terrain.",
    sourceUrl: "https://science.nasa.gov/saturn/moons/rhea/",
  },
  Saturn_Tethys: {
    text: "Tethys sports a vast canyon system, Ithaca Chasma, stretching much of its circumference.",
    sourceUrl: "https://science.nasa.gov/saturn/moons/tethys/",
  },
  Saturn_Janus: {
    text: "Janus shares an orbit with the moon Epimetheus, the two swapping places every few years.",
    sourceUrl: "https://science.nasa.gov/saturn/moons/janus/",
  },
  Saturn_Enceladus: {
    text: "Enceladus vents water vapor and ice from fractures near its south pole.",
    sourceUrl: "https://science.nasa.gov/saturn/moons/enceladus/",
  },
  Lab_Saturn: {
    text: "Saturn is less dense than water and would float in a bathtub large enough to hold it.",
    sourceUrl: "https://science.nasa.gov/saturn/facts/",
  },
  Saturn_Hyperion: {
    text: "Hyperion tumbles chaotically because it is shaped irregularly and tugged by Titan.",
    sourceUrl: "https://science.nasa.gov/saturn/moons/hyperion/",
  },
  Neptune_Nereid: {
    text: "Nereid follows one of the most eccentric moon orbits in the solar system.",
    sourceUrl: "https://science.nasa.gov/neptune/moons/nereid/",
  },
  Dock_Neptune: {
    text: "Neptune's winds can exceed 1,200 miles per hour, the fastest measured on any planet.",
    sourceUrl: "https://science.nasa.gov/neptune/facts/",
  },
  Lab_Neptune: {
    text: "Neptune was the first planet located through mathematics before it was seen in a telescope.",
    sourceUrl: "https://science.nasa.gov/neptune/facts/",
  },
  Neptune_Triton: {
    text: "Triton orbits Neptune backward and is thought to be a captured Kuiper Belt object.",
    sourceUrl: "https://science.nasa.gov/neptune/moons/triton/",
  },
  Lab_Earth: {
    text: "Earth's magnetic field shields the atmosphere by deflecting charged particles from the Sun.",
    sourceUrl: "https://science.nasa.gov/earth/facts/",
  },
  Lab_Jupiter: {
    text: "Jupiter's strong magnetic field generates auroras larger than the entire Earth.",
    sourceUrl: "https://science.nasa.gov/jupiter/facts/",
  },
  Jupiter_Himalia: {
    text: "Himalia is the largest member of Jupiter's family of irregular outer moons.",
    sourceUrl: "https://science.nasa.gov/jupiter/moons/",
  },
  Jupiter_Europa: {
    text: "Europa's fractured ice shell likely covers a salty global ocean in contact with a rocky seafloor.",
    sourceUrl: "https://science.nasa.gov/jupiter/moons/europa/",
  },
  Jupiter_Amalthea: {
    text: "Amalthea is red-tinted and potato-shaped, orbiting within Jupiter's faint main ring.",
    sourceUrl: "https://science.nasa.gov/jupiter/moons/amalthea/",
  },
  Jupiter_Adrastea: {
    text: "Adrastea is one of the smallest known moons and helps shepherd material in Jupiter's ring.",
    sourceUrl: "https://science.nasa.gov/jupiter/moons/",
  },
  Uranus_Titania: {
    text: "Titania is Uranus's largest moon, with canyons that cut across mixed bright and dark regions.",
    sourceUrl: "https://science.nasa.gov/uranus/moons/titania/",
  },
  Saturn_Titan: {
    text: "Titan is the only moon known to have a dense nitrogen atmosphere and standing lakes of liquid methane.",
    sourceUrl: "https://science.nasa.gov/saturn/moons/titan/",
  },
  Station_1: {
    text: "The Sun holds about 99.8 percent of all the mass in the solar system.",
    sourceUrl: "https://science.nasa.gov/sun/facts/",
  },
  Station_2: {
    text: "Jupiter has the shortest day of any planet, spinning once about every 10 hours.",
    sourceUrl: "https://science.nasa.gov/jupiter/facts/",
  },
  Station_3: {
    text: "Vesta, the largest asteroid in the main belt between Mars and Jupiter, is about 329 miles across.",
    sourceUrl: "https://science.nasa.gov/solar-system/asteroids/facts/",
  },
  Station_4: {
    text: "Uranus is circled by 13 faint rings.",
    sourceUrl: "https://science.nasa.gov/uranus/facts/",
  },
  Station_5: {
    text: "Winds on Mars can whip up dust storms that cover much of the planet for months.",
    sourceUrl: "https://science.nasa.gov/mars/facts/",
  },
  Station_6: {
    text: "A year on Saturn lasts about 29.4 Earth years.",
    sourceUrl: "https://science.nasa.gov/saturn/facts/",
  },
  Station_7: {
    text: "Saturn's rings reach up to 175,000 miles from the planet, yet the main rings are typically only about 30 feet thick.",
    sourceUrl: "https://science.nasa.gov/saturn/facts/",
  },
  Station_8: {
    text: "Launched in 1977, Voyager 1 is the farthest spacecraft from Earth and crossed into interstellar space in 2012.",
    sourceUrl: "https://science.nasa.gov/mission/voyager/voyager-1/",
  },
  Station_9: {
    text: "A single year on Neptune lasts about 165 Earth years.",
    sourceUrl: "https://science.nasa.gov/neptune/facts/",
  },
};