import mongoose from 'mongoose';

const teamSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    color: { type: String, default: '#10B981' },
    players: { type: [String], default: [] },
    bowlers: { type: [String], default: [] }
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    role: { type: String, enum: ['fan', 'admin'], default: 'fan', required: true }
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        return ret;
      }
    }
  }
);

const matchSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, unique: true, lowercase: true, trim: true },
    title: { type: String, required: true, trim: true },
    shortTitle: { type: String, required: true, trim: true },
    format: { type: String, default: 'T6' },
    venue: { type: String, default: 'Wankhede Stadium, Mumbai' },
    oversLimit: { type: Number, default: 6, min: 1, max: 50 },
    maxWickets: { type: Number, default: 10, min: 1, max: 10 },
    teamA: { type: teamSchema, required: true },
    teamB: { type: teamSchema, required: true },
    battingFirst: { type: String, enum: ['A', 'B'], default: 'A' },
    status: {
      type: String,
      enum: ['scheduled', 'live', 'innings_break', 'completed'],
      default: 'live'
    },
    currentCycle: { type: Number, default: 1, min: 1 },
    currentInnings: { type: Number, enum: [1, 2], default: 1 },
    lastSeq: { type: Number, default: 0, min: 0 },
    simulatorEnabled: { type: Boolean, default: true },
    simulatorPaused: { type: Boolean, default: false },
    ballIntervalMs: { type: Number, default: 2500 },
    isLooping: { type: Boolean, default: false },
    nextTransitionAt: { type: Date, default: null },
    lastBallAt: { type: Date, default: null },
    simLockOwner: { type: String, default: null },
    simLockUntil: { type: Date, default: null },
    winner: { type: String, default: null },
    resultText: { type: String, default: null }
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret.matchId;
        delete ret._id;
        delete ret.__v;
        return ret;
      }
    }
  }
);

matchSchema.index({ simulatorEnabled: 1, simulatorPaused: 1 });

const ballSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, lowercase: true, trim: true },
    seq: { type: Number, required: true },
    cycle: { type: Number, required: true, default: 1 },
    innings: { type: Number, enum: [1, 2], required: true },
    over: { type: Number, required: true, min: 1 },
    ballInOver: { type: Number, required: true, min: 0, max: 6 },
    battingTeam: { type: String, required: true },
    bowlingTeam: { type: String, required: true },
    striker: { type: String, required: true },
    nonStriker: { type: String, required: true },
    bowler: { type: String, required: true },
    runsBat: { type: Number, required: true, min: 0, max: 6 },
    extras: { type: Number, required: true, min: 0, default: 0 },
    extraType: {
      type: String,
      enum: ['wide', 'noball', 'bye', 'legbye', null],
      default: null
    },
    totalRuns: { type: Number, required: true, min: 0 },
    isLegal: { type: Boolean, required: true, default: true },
    isWicket: { type: Boolean, required: true, default: false },
    wicketType: {
      type: String,
      enum: ['bowled', 'caught', 'lbw', 'runout', 'stumped', null],
      default: null
    },
    dismissedPlayer: { type: String, default: null },
    fielder: { type: String, default: null },
    label: { type: String, required: true },
    eventTag: {
      type: String,
      enum: ['FOUR', 'SIX', 'WICKET', 'DOT', 'EXTRA', 'OVER_END', 'INNINGS_END', 'MATCH_END', null],
      default: null
    },
    teamRuns: { type: Number, required: true, default: 0 },
    teamWickets: { type: Number, required: true, default: 0 },
    legalBalls: { type: Number, required: true, default: 0 },
    oversText: { type: String, required: true, default: '0.0' },
    runRate: { type: Number, required: true, default: 0 },
    commentary: { type: String, default: null },
    commentaryProvider: { type: String, default: null },
    commentaryStatus: {
      type: String,
      enum: ['pending', 'ready', 'fallback'],
      default: 'pending'
    },
    timestamp: { type: Date, default: Date.now }
  },
  {
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        delete ret._id;
        return ret;
      }
    }
  }
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, cycle: 1, seq: 1 });
ballSchema.index({ matchId: 1, cycle: 1, innings: 1, over: 1 });

const predictionSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, lowercase: true, trim: true },
    cycle: { type: Number, required: true, default: 1 },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    userName: { type: String, required: true, trim: true },
    innings: { type: Number, enum: [1, 2], required: true },
    over: { type: Number, required: true, min: 1 },
    bucket: { type: String, enum: ['0-5', '6-10', '11+'], required: true },
    status: { type: String, enum: ['open', 'scored'], default: 'open' },
    actualRuns: { type: Number, default: null },
    actualBucket: { type: String, enum: ['0-5', '6-10', '11+', null], default: null },
    points: { type: Number, default: 0 },
    scoredAt: { type: Date, default: null }
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        ret.userId = String(ret.userId);
        delete ret._id;
        delete ret.__v;
        return ret;
      }
    }
  }
);

predictionSchema.index(
  { matchId: 1, cycle: 1, userId: 1, innings: 1, over: 1 },
  { unique: true }
);
predictionSchema.index({ matchId: 1, cycle: 1, innings: 1, over: 1, status: 1 });
predictionSchema.index({ matchId: 1, status: 1, points: -1 });

const chatMessageSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, lowercase: true, trim: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    userName: { type: String, required: true, trim: true },
    text: { type: String, required: true, trim: true, maxlength: 400 },
    moderationProvider: { type: String, default: 'deterministic' },
    createdAt: { type: Date, default: Date.now }
  },
  {
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        ret.userId = String(ret.userId);
        delete ret._id;
        return ret;
      }
    }
  }
);

chatMessageSchema.index({ matchId: 1, createdAt: -1 });

const inningsSummarySchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, lowercase: true, trim: true },
    cycle: { type: Number, required: true },
    innings: { type: Number, enum: [1, 2], required: true },
    battingTeam: { type: String, required: true },
    runs: { type: Number, required: true },
    wickets: { type: Number, required: true },
    overs: { type: String, required: true },
    runRate: { type: Number, required: true },
    headline: { type: String, required: true },
    highlights: { type: [String], default: [] },
    provider: { type: String, default: 'deterministic' },
    createdAt: { type: Date, default: Date.now }
  },
  {
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        return ret;
      }
    }
  }
);

inningsSummarySchema.index({ matchId: 1, cycle: 1, innings: 1 }, { unique: true });

const pushSubscriptionSchema = new mongoose.Schema(
  {
    endpoint: { type: String, required: true, unique: true },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true }
    },
    matchId: { type: String, default: 'demo', lowercase: true, trim: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    createdAt: { type: Date, default: Date.now }
  },
  { versionKey: false }
);

pushSubscriptionSchema.index({ matchId: 1 });

export const User = mongoose.models.User || mongoose.model('User', userSchema);
export const Match = mongoose.models.Match || mongoose.model('Match', matchSchema);
export const Ball = mongoose.models.Ball || mongoose.model('Ball', ballSchema);
export const Prediction =
  mongoose.models.Prediction || mongoose.model('Prediction', predictionSchema);
export const ChatMessage =
  mongoose.models.ChatMessage || mongoose.model('ChatMessage', chatMessageSchema);
export const InningsSummary =
  mongoose.models.InningsSummary || mongoose.model('InningsSummary', inningsSummarySchema);
export const PushSubscription =
  mongoose.models.PushSubscription || mongoose.model('PushSubscription', pushSubscriptionSchema);
