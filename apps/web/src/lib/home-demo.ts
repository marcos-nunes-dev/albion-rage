// The home's live pieces of a report (components/home-demo.tsx), from real fights: one drop, the engage just
// before it, the fight's rhythm and its guilds (Driftwood Vale), a player's page from the same fight, a brawl's
// sides (Gravemound Cliffs) and that night's fights. Weapons, skills, guilds, times, numbers and positions are
// as the report has them; every player's name is invented, and no enemy player is named. Times in ms from the
// drop's first skill to land (the engage's first hit); positions 0-100 on the map's window (map: the zone's
// minimap, sized and placed so the window shows). Built by a local script from the audit's data.

/** {x, y} on the map's window, 0-100. */
type Point = [number, number]

export interface DemoDropSkill {
  name: string
  weaponId: string
  role: string
  spell: string
  castMs: number | null
  landMs: number | null
  /** The analysis' status (@ang/report attackStatusOf). */
  status: string
  /** Landed off the point or the wrong way. */
  off: boolean
  aim: Point | null
  targets: number
}

export const DROP: {
  at: string
  hit: number
  damage: number
  kills: number
  good: number
  graded: number
  zone: string
  map: { size: number; x: number; y: number }
  skills: DemoDropSkill[]
  enemies: Point[]
} = {
  at: '02:31:42',
  hit: 13,
  damage: 20892,
  kills: 6,
  good: 4,
  graded: 6,
  zone: '1321',
  map: {
    size: 1736.3,
    x: 71.0,
    y: 41.1,
  },
  skills: [
    {
      name: 'Geleira',
      weaponId: 'T7_2H_LONGBOW@1',
      role: 'Ranged',
      spell: 'ARROWRAIN',
      castMs: -1004,
      landMs: 450,
      status: 'ok',
      off: false,
      aim: [32.3, 48.5],
      targets: 8,
    },
    {
      name: 'Lanceiro',
      weaponId: 'T6_2H_HARPOON_HELL@2',
      role: 'Pierce',
      spell: 'TAINTED_STEEL',
      castMs: -311,
      landMs: 144,
      status: 'ok',
      off: false,
      aim: [66.5, 51.7],
      targets: 12,
    },
    {
      name: 'Golemzin',
      weaponId: 'T8_2H_POLEHAMMER',
      role: 'CC / puxão',
      spell: 'GROUNDBREAKER2',
      castMs: -301,
      landMs: 0,
      status: 'anchor',
      off: false,
      aim: [81.9, 43.9],
      targets: 6,
    },
    {
      name: 'Justiceiro',
      weaponId: 'T5_MAIN_ARCANESTAFF_UNDEAD@3',
      role: 'CC / puxão',
      spell: 'BLACKHOLE',
      castMs: -104,
      landMs: 896,
      status: 'late',
      off: false,
      aim: [62.6, 49.2],
      targets: 5,
    },
    {
      name: 'Punhos',
      weaponId: 'T5_2H_ICECRYSTAL_UNDEAD@3',
      role: 'Perma (Prisma)',
      spell: 'FROST_ULTIMATE',
      castMs: 453,
      landMs: 1547,
      status: 'ok',
      off: false,
      aim: [66.4, 50.5],
      targets: 3,
    },
    {
      name: 'Talhador',
      weaponId: 'T6_2H_GLAIVE_CRYSTAL@3',
      role: 'Burst (AoE)',
      spell: 'SPEAR_AOE_FINISHER',
      castMs: 758,
      landMs: null,
      status: 'missed',
      off: false,
      aim: [63.8, 47.9],
      targets: 0,
    },
    {
      name: 'Arpoador',
      weaponId: 'T8_2H_KNUCKLES_SET3@2',
      role: 'Burst (AoE)',
      spell: 'IMPULSE_PUNCH',
      castMs: 1173,
      landMs: 1143,
      status: 'ok',
      off: false,
      aim: [65.9, 51.0],
      targets: 7,
    },
    {
      name: 'Reinolino',
      weaponId: 'T7_MAIN_ARCANESTAFF@1',
      role: 'CC / puxão',
      spell: '',
      castMs: null,
      landMs: null,
      status: 'far',
      off: false,
      aim: null,
      targets: 0,
    },
    {
      name: 'Cravadinho',
      weaponId: 'T5_2H_ICECRYSTAL_UNDEAD@3',
      role: 'Perma (Prisma)',
      spell: '',
      castMs: null,
      landMs: null,
      status: 'cooldown',
      off: false,
      aim: null,
      targets: 0,
    },
    {
      name: 'Archeiro',
      weaponId: 'T5_MAIN_ROCKMACE_KEEPER@2',
      role: 'CC / puxão',
      spell: '',
      castMs: null,
      landMs: null,
      status: 'cooldown',
      off: false,
      aim: null,
      targets: 0,
    },
    {
      name: 'Fenda',
      weaponId: 'T6_2H_AXE_AVALON@3',
      role: 'Pierce',
      spell: '',
      castMs: null,
      landMs: null,
      status: 'cooldown',
      off: false,
      aim: null,
      targets: 0,
    },
    {
      name: 'Prismatico',
      weaponId: 'T4_MAIN_ROCKMACE_KEEPER@3',
      role: 'CC / puxão',
      spell: '',
      castMs: null,
      landMs: null,
      status: 'cooldown',
      off: false,
      aim: null,
      targets: 0,
    },
    {
      name: 'Socador',
      weaponId: 'T5_MAIN_CURSEDSTAFF_CRYSTAL@3',
      role: 'CC / puxão',
      spell: '',
      castMs: null,
      landMs: null,
      status: 'maybeCooldown',
      off: false,
      aim: null,
      targets: 0,
    },
  ],
  enemies: [
    [94.4, 45.5],
    [70.0, 55.5],
    [67.2, 50.2],
    [66.5, 51.7],
    [78.2, 36.9],
    [81.9, 43.9],
    [64.8, 46.2],
    [56.8, 59.8],
    [84.3, 40.4],
    [59.1, 49.3],
    [91.9, 20.1],
    [86.3, 35.6],
    [73.1, 46.7],
    [83.9, 25.3],
  ],
}

export const DEFENSE: {
  at: string
  enemyGuild: string
  enemySkills: { spell: string; ms: number }[]
  hitAllies: number
  taken: number
  died: number
  allies: {
    name: string
    weaponId: string
    hits: number[]
    damage: number
    died: boolean
    used: { spell: string; ms: number; kind: string }[]
  }[]
  reactions: { name: string; role: string; spell: string; ms: number; status: string }[]
  groups: { label: string; required: number; together: number; ok: boolean }[]
} = {
  at: '02:31:32',
  enemyGuild: 'Wiping Squad',
  enemySkills: [
    {
      spell: 'CARTWHEEL',
      ms: -973,
    },
    {
      spell: 'QS_SLOWROPE',
      ms: 0,
    },
    {
      spell: 'DIVINE_JUMP',
      ms: 1104,
    },
    {
      spell: 'CURSED_SPLAT',
      ms: 1894,
    },
    {
      spell: 'GLACIALFIELD',
      ms: 4183,
    },
    {
      spell: 'ENIGMA_BLADE',
      ms: 4681,
    },
    {
      spell: 'CHARGE_ROOT',
      ms: 5128,
    },
    {
      spell: 'SHATTER_Q',
      ms: 5252,
    },
  ],
  hitAllies: 14,
  taken: 16450,
  died: 0,
  allies: [
    {
      name: 'Martelinho',
      weaponId: 'T6_MAIN_HOLYSTAFF_AVALON@2',
      hits: [-973, 4183, 5252, 6350, 8690, 8763],
      damage: 2323,
      died: false,
      used: [
        {
          spell: 'SELF_CLEANSE',
          ms: 4034,
          kind: 'head',
        },
        {
          spell: 'CASTBUBBLE',
          ms: 5690,
          kind: 'armor',
        },
      ],
    },
    {
      name: 'Corvo',
      weaponId: 'T6_MAIN_HOLYSTAFF_AVALON@2',
      hits: [-973, 4183, 6350],
      damage: 955,
      died: false,
      used: [
        {
          spell: 'CASTBUBBLE',
          ms: 7250,
          kind: 'armor',
        },
      ],
    },
    {
      name: 'Justiceiro',
      weaponId: 'T5_MAIN_ARCANESTAFF_UNDEAD@3',
      hits: [-973, 4183],
      damage: 580,
      died: false,
      used: [
        {
          spell: 'DMG_BLINK',
          ms: 6229,
          kind: 'shoes',
        },
      ],
    },
    {
      name: 'Golemzin',
      weaponId: 'T8_2H_POLEHAMMER',
      hits: [1894, 4183, 4681, 5128, 7062, 8690],
      damage: 2134,
      died: false,
      used: [
        {
          spell: 'ARMOR_WEB',
          ms: 917,
          kind: 'armor',
        },
        {
          spell: 'POTION_MAXHP_P5',
          ms: 9103,
          kind: 'potion',
        },
      ],
    },
    {
      name: 'Reinolino',
      weaponId: 'T7_MAIN_ARCANESTAFF@1',
      hits: [1894, 4183, 4681, 5252, 6350, 7062],
      damage: 912,
      died: false,
      used: [
        {
          spell: 'WINDWALL',
          ms: -728,
          kind: 'armor',
        },
        {
          spell: 'BLINK',
          ms: 3986,
          kind: 'shoes',
        },
      ],
    },
    {
      name: 'Archeiro',
      weaponId: 'T5_MAIN_ROCKMACE_KEEPER@2',
      hits: [4183, 5252, 5795, 6350, 7062, 8690],
      damage: 2723,
      died: false,
      used: [
        {
          spell: 'POTION_MAXHP_P5',
          ms: 9678,
          kind: 'potion',
        },
        {
          spell: 'DMG_BLINK',
          ms: 13591,
          kind: 'shoes',
        },
      ],
    },
    {
      name: 'Arpoador',
      weaponId: 'T8_2H_KNUCKLES_SET3@2',
      hits: [4183, 5252, 5795, 6350, 8690, 12916],
      damage: 1820,
      died: false,
      used: [
        {
          spell: 'DMG_BLINK',
          ms: 8835,
          kind: 'shoes',
        },
        {
          spell: 'IMMORTAL',
          ms: 14319,
          kind: 'head',
        },
      ],
    },
    {
      name: 'Prismatico',
      weaponId: 'T4_MAIN_ROCKMACE_KEEPER@3',
      hits: [4183, 4681, 5252, 6350, 7062, 9503],
      damage: 1344,
      died: false,
      used: [
        {
          spell: 'POTION_MAXHP_P5',
          ms: 2570,
          kind: 'potion',
        },
        {
          spell: 'CC_BLOCK',
          ms: 15215,
          kind: 'shoes',
        },
      ],
    },
    {
      name: 'Talhador',
      weaponId: 'T6_2H_GLAIVE_CRYSTAL@3',
      hits: [4183, 5252, 5795, 6350],
      damage: 1197,
      died: false,
      used: [
        {
          spell: 'POTION_MAXHP_P5',
          ms: 4990,
          kind: 'potion',
        },
        {
          spell: 'DMG_BLINK',
          ms: 7222,
          kind: 'shoes',
        },
      ],
    },
    {
      name: 'Geleira',
      weaponId: 'T7_2H_LONGBOW@1',
      hits: [4183],
      damage: 929,
      died: false,
      used: [
        {
          spell: 'CASTBUBBLE',
          ms: 4679,
          kind: 'armor',
        },
        {
          spell: 'DMG_BLINK',
          ms: 5286,
          kind: 'shoes',
        },
      ],
    },
  ],
  reactions: [
    {
      name: 'Reinolino',
      role: 'Armadura de Cavaleiro (muralha)',
      spell: 'WINDWALL',
      ms: -728,
      status: 'ok',
    },
    {
      name: 'Reinolino',
      role: 'Purificação Motivadora (limpeza)',
      spell: 'CLEANSESPEED2',
      ms: 6770,
      status: 'late',
    },
    {
      name: 'Martelinho',
      role: 'Robe da Pureza',
      spell: 'CASTBUBBLE',
      ms: 5690,
      status: 'late',
    },
    {
      name: 'Martelinho',
      role: 'Capuz de Purificação (limpeza)',
      spell: 'SELF_CLEANSE',
      ms: 4979,
      status: 'late',
    },
  ],
  groups: [
    {
      label: 'Armadura Demoníaca',
      required: 2,
      together: 0,
      ok: false,
    },
    {
      label: 'Armadura de Judicante',
      required: 1,
      together: 0,
      ok: false,
    },
    {
      label: 'Armadura de Cavaleiro (muralha)',
      required: 1,
      together: 1,
      ok: true,
    },
  ],
}

export const RHYTHM: {
  bucket: number
  dealt: number[]
  taken: number[]
  /** [first bin, last bin, kind]. */
  phases: [number, number, string][]
  kills: number[]
  deaths: number[]
  startS: number
} = {
  bucket: 5,
  dealt: [
    0.0, 0.4, 6.7, 0.4, 0.4, 0.3, 21.4, 0.5, 0.1, 0.0, 0.2, 9.4, 1.0, 0.0, 0.0, 4.2, 1.7, 0.5, 0.0, 0.1, 0.1, 0.4, 1.6, 1.8, 0.1, 0.1, 0.4,
    3.6, 0.2, 1.0, 1.7, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.4, 0.0, 0.0, 0.9, 4.1, 2.0, 0.6, 1.1, 2.0,
  ],
  taken: [
    0.2, 0.0, 0.7, 0.5, 9.5, 3.6, 0.8, 0.3, 0.2, 0.1, 1.5, 0.1, 0.4, 0.0, 0.0, 0.2, 1.0, 3.1, 0.4, 0.4, 0.5, 0.4, 7.0, 5.1, 0.7, 0.5, 0.2,
    0.0, 0.6, 1.4, 0.7, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.2, 0.1, 0.0, 0.0, 0.0,
  ],
  phases: [
    [1, 3, 'attack'],
    [3, 5, 'defense'],
    [5, 6, 'attack'],
    [10, 12, 'attack'],
    [15, 15, 'attack'],
    [16, 16, 'defense'],
    [22, 23, 'trade'],
    [26, 27, 'attack'],
    [30, 30, 'attack'],
    [40, 42, 'attack'],
    [44, 46, 'attack'],
  ],
  kills: [6, 11, 15, 30, 44, 46],
  deaths: [],
  startS: 35,
}

export const VERSUS: {
  name: string
  side: string
  players: number
  kills: number
  deaths: number
  damage: number
  healing: number
  cc: number
}[] = [
  {
    name: 'S L I C E D',
    side: 'ours',
    players: 18,
    kills: 11,
    deaths: 0,
    damage: 69.4,
    healing: 55.6,
    cc: 204,
  },
  {
    name: 'Wiping Squad',
    side: 'theirs',
    players: 20,
    kills: 0,
    deaths: 11,
    damage: 40.5,
    healing: 32.4,
    cc: 190,
  },
]

export const PLAYER = {
  name: 'Arpoador',
  weapon: 'Manoplas Cravadas',
  weaponId: 'T8_2H_KNUCKLES_SET3@2',
  role: 'Dano',
  guild: 'S L I C E D',
  damage: 16262,
  perMin: 5950,
  guildPerMin: 2614,
  perDrop: 1793,
  targets: 1.9,
  drops: 9,
  guildPerDrop: 788,
  rank: 1,
  sameRole: 8,
  graded: 9,
  good: 4,
  late: 4,
  kills: 2,
  deaths: 0,
}

export const BRAWL: { zone: string; ratio: number; rows: { label: string; ours: number; theirs: number; unit: string }[] } = {
  zone: 'Gravemound Cliffs',
  ratio: 1.1,
  rows: [
    {
      label: 'CC total',
      ours: 780,
      theirs: 795,
      unit: ' s',
    },
    {
      label: 'Purges',
      ours: 24,
      theirs: 5,
      unit: '',
    },
    {
      label: 'Cleanses',
      ours: 80,
      theirs: 22,
      unit: '',
    },
  ],
}

/** That night's fights (the "several fights" card). */
export const MULTI_FIGHTS: string[] = ['02:30 · Driftwood Vale', '02:45 · Wetgrave Bog', '02:51 · Frostseep Crevasse']

/** A player of the drop it could not judge, and how it said so (the "no data" card). */
export const NO_DATA_PLAYER = {
  name: 'Socador',
  status: 'maybeCooldown',
}

/** The skills' names as the report has them (Portuguese; English from the game's names). */
export const SPELL_NAMES: Record<string, string> = {
  ARMOR_WEB: 'Teia Mítica',
  ARROWRAIN: 'Chuva de Flechas',
  BLACKHOLE: 'Buraco Negro',
  BLINK: 'Lampejo',
  CARTWHEEL: 'Salto Mortal',
  CASTBUBBLE: 'Emissão de Energia',
  CC_BLOCK: 'Premonição',
  CHARGE_ROOT: 'Investida Ardilosa',
  CLEANSESPEED2: 'Purificação Motivadora',
  CURSED_SPLAT: 'Piche Amaldiçoado',
  DIVINE_JUMP: 'Intervenção Divina',
  DMG_BLINK: 'Lampejo Feroz',
  ENIGMA_BLADE: 'Lâmina Enigmática',
  FROST_ULTIMATE: 'Cristal de Gelo',
  GLACIALFIELD: 'Inferno Congelado',
  GROUNDBREAKER2: 'Quebra-chão',
  IMMORTAL: 'Imortal',
  IMPULSE_PUNCH: 'Colapso Gravitacional',
  POTION_MAXHP_P5: 'Poção de Crescimento',
  QS_SLOWROPE: 'Pedras Místicas',
  SELF_CLEANSE: 'Purificação',
  SHATTER_Q: 'Surto Congelado',
  SPEAR_AOE_FINISHER: 'Fio da Navalha',
  TAINTED_STEEL: 'Aço Corrompido',
  WINDWALL: 'Parede de Vento',
}

export const DEMO_GUILDS = {
  ours: 'S L I C E D',
  theirs: 'Wiping Squad',
}
