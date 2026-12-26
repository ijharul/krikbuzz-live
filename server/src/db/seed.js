import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { Match, User } from './models.js';
import { connectMongo, disconnectMongo } from './mongo.js';

const DEMO_MATCHES = [
  {
    matchId: 'demo',
    title: 'IND vs AUS · T6 Live Demo',
    shortTitle: 'IND vs AUS',
    format: 'T6',
    venue: 'Wankhede Stadium, Mumbai',
    oversLimit: env.demoOversLimit,
    maxWickets: 10,
    battingFirst: 'A',
    status: 'live',
    currentCycle: 1,
    currentInnings: 1,
    lastSeq: 0,
    simulatorEnabled: true,
    simulatorPaused: false,
    ballIntervalMs: env.demoBallIntervalMs,
    isLooping: true,
    teamA: {
      code: 'IND',
      name: 'India',
      color: '#1D4ED8',
      players: [
        'Rohit Sharma',
        'Yashasvi Jaiswal',
        'Virat Kohli',
        'Suryakumar Yadav',
        'Rishabh Pant',
        'Hardik Pandya',
        'Ravindra Jadeja',
        'Axar Patel',
        'Kuldeep Yadav',
        'Jasprit Bumrah',
        'Mohammed Siraj'
      ],
      bowlers: [
        'Jasprit Bumrah',
        'Mohammed Siraj',
        'Hardik Pandya',
        'Ravindra Jadeja',
        'Kuldeep Yadav',
        'Axar Patel'
      ]
    },
    teamB: {
      code: 'AUS',
      name: 'Australia',
      color: '#D97706',
      players: [
        'Travis Head',
        'Mitchell Marsh',
        'Steve Smith',
        'Glenn Maxwell',
        'Marcus Stoinis',
        'Tim David',
        'Josh Inglis',
        'Pat Cummins',
        'Mitchell Starc',
        'Adam Zampa',
        'Josh Hazlewood'
      ],
      bowlers: [
        'Mitchell Starc',
        'Josh Hazlewood',
        'Pat Cummins',
        'Adam Zampa',
        'Glenn Maxwell',
        'Marcus Stoinis'
      ]
    }
  },
  {
    matchId: 'ipl-demo',
    title: 'MI vs CSK · T6 Classic',
    shortTitle: 'MI vs CSK',
    format: 'T6',
    venue: 'M. A. Chidambaram Stadium, Chennai',
    oversLimit: env.demoOversLimit,
    maxWickets: 10,
    battingFirst: 'A',
    status: 'scheduled',
    currentCycle: 1,
    currentInnings: 1,
    lastSeq: 0,
    simulatorEnabled: false,
    simulatorPaused: false,
    ballIntervalMs: env.demoBallIntervalMs,
    isLooping: false,
    teamA: {
      code: 'MI',
      name: 'Mumbai Indians',
      color: '#004BA0',
      players: [
        'Rohit Sharma',
        'Ishan Kishan',
        'Suryakumar Yadav',
        'Tilak Varma',
        'Hardik Pandya',
        'Tim David',
        'Nehal Wadhera',
        'Gerald Coetzee',
        'Piyush Chawla',
        'Jasprit Bumrah',
        'Akash Madhwal'
      ],
      bowlers: [
        'Jasprit Bumrah',
        'Gerald Coetzee',
        'Hardik Pandya',
        'Piyush Chawla',
        'Akash Madhwal'
      ]
    },
    teamB: {
      code: 'CSK',
      name: 'Chennai Super Kings',
      color: '#EAB308',
      players: [
        'Ruturaj Gaikwad',
        'Rachin Ravindra',
        'Ajinkya Rahane',
        'Daryl Mitchell',
        'Shivam Dube',
        'Ravindra Jadeja',
        'MS Dhoni',
        'Shardul Thakur',
        'Deepak Chahar',
        'Matheesha Pathirana',
        'Mustafizur Rahman'
      ],
      bowlers: [
        'Deepak Chahar',
        'Matheesha Pathirana',
        'Mustafizur Rahman',
        'Ravindra Jadeja',
        'Shardul Thakur'
      ]
    }
  },
  {
    matchId: 'eng-sa-demo',
    title: 'ENG vs SA · T6 Series',
    shortTitle: 'ENG vs SA',
    format: 'T6',
    venue: "Lord's Cricket Ground, London",
    oversLimit: env.demoOversLimit,
    maxWickets: 10,
    battingFirst: 'A',
    status: 'scheduled',
    currentCycle: 1,
    currentInnings: 1,
    lastSeq: 0,
    simulatorEnabled: false,
    simulatorPaused: false,
    ballIntervalMs: env.demoBallIntervalMs,
    isLooping: false,
    teamA: {
      code: 'ENG',
      name: 'England',
      color: '#1E40AF',
      players: [
        'Jos Buttler',
        'Phil Salt',
        'Will Jacks',
        'Harry Brook',
        'Liam Livingstone',
        'Sam Curran',
        'Moeen Ali',
        'Jofra Archer',
        'Adil Rashid',
        'Mark Wood',
        'Reece Topley'
      ],
      bowlers: [
        'Jofra Archer',
        'Mark Wood',
        'Reece Topley',
        'Sam Curran',
        'Adil Rashid',
        'Moeen Ali'
      ]
    },
    teamB: {
      code: 'SA',
      name: 'South Africa',
      color: '#059669',
      players: [
        'Quinton de Kock',
        'Reeza Hendricks',
        'Aiden Markram',
        'Heinrich Klaasen',
        'David Miller',
        'Tristan Stubbs',
        'Marco Jansen',
        'Keshav Maharaj',
        'Kagiso Rabada',
        'Anrich Nortje',
        'Tabraiz Shamsi'
      ],
      bowlers: [
        'Kagiso Rabada',
        'Anrich Nortje',
        'Marco Jansen',
        'Keshav Maharaj',
        'Tabraiz Shamsi'
      ]
    }
  }
];

async function upsertSeedUser({ email, password, name, role }) {
  if (!email || !password) return null;
  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) return existing;

  const passwordHash = await bcrypt.hash(password, 10);
  return User.create({
    email: email.toLowerCase(),
    passwordHash,
    name,
    role
  });
}

export async function seedDatabase() {
  const createdUsers = [];
  const admin = await upsertSeedUser({
    email: env.seedAdminEmail,
    password: env.seedAdminPassword,
    name: env.seedAdminName,
    role: 'admin'
  });
  if (admin) createdUsers.push(admin.email);

  const fan = await upsertSeedUser({
    email: env.seedFanEmail,
    password: env.seedFanPassword,
    name: env.seedFanName,
    role: 'fan'
  });
  if (fan) createdUsers.push(fan.email);

  const matchIds = [];
  for (const matchData of DEMO_MATCHES) {
    await Match.updateOne(
      { matchId: matchData.matchId },
      { $setOnInsert: matchData },
      { upsert: true }
    );
    matchIds.push(matchData.matchId);
  }

  await Match.updateOne(
    { matchId: 'demo', ballIntervalMs: { $gt: env.demoBallIntervalMs } },
    { $set: { ballIntervalMs: env.demoBallIntervalMs } }
  );

  return { users: createdUsers, matches: matchIds };
}

const isMain =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  connectMongo()
    .then(async () => {
      const result = await seedDatabase();
      console.log('[seed] Seed complete:', result);
    })
    .catch((err) => {
      console.error('[seed] Failed:', err?.message || err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await disconnectMongo();
    });
}
