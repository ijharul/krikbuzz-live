import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Loader2,
  MapPin,
  Plus,
  SlidersHorizontal,
  X
} from 'lucide-react';
import TeamFlag from './TeamFlag';

export const PRESET_TEAMS = [
  {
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
  {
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
  },
  {
    code: 'ENG',
    name: 'England',
    color: '#CE1124',
    players: [
      'Phil Salt',
      'Jos Buttler',
      'Will Jacks',
      'Jonny Bairstow',
      'Harry Brook',
      'Liam Livingstone',
      'Moeen Ali',
      'Sam Curran',
      'Jofra Archer',
      'Adil Rashid',
      'Mark Wood'
    ],
    bowlers: [
      'Jofra Archer',
      'Mark Wood',
      'Sam Curran',
      'Adil Rashid',
      'Moeen Ali',
      'Liam Livingstone'
    ]
  },
  {
    code: 'PAK',
    name: 'Pakistan',
    color: '#01411C',
    players: [
      'Babar Azam',
      'Mohammad Rizwan',
      'Fakhar Zaman',
      'Saim Ayub',
      'Iftikhar Ahmed',
      'Shadab Khan',
      'Imad Wasim',
      'Shaheen Afridi',
      'Naseem Shah',
      'Haris Rauf',
      'Abrar Ahmed'
    ],
    bowlers: [
      'Shaheen Afridi',
      'Naseem Shah',
      'Haris Rauf',
      'Shadab Khan',
      'Imad Wasim',
      'Abrar Ahmed'
    ]
  },
  {
    code: 'SA',
    name: 'South Africa',
    color: '#007749',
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
      'Tabraiz Shamsi',
      'Aiden Markram'
    ]
  },
  {
    code: 'NZ',
    name: 'New Zealand',
    color: '#1E293B',
    players: [
      'Finn Allen',
      'Devon Conway',
      'Kane Williamson',
      'Rachin Ravindra',
      'Daryl Mitchell',
      'Glenn Phillips',
      'Mitchell Santner',
      'James Neesham',
      'Matt Henry',
      'Trent Boult',
      'Lockie Ferguson'
    ],
    bowlers: [
      'Trent Boult',
      'Lockie Ferguson',
      'Matt Henry',
      'Mitchell Santner',
      'James Neesham',
      'Rachin Ravindra'
    ]
  },
  {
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
  {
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
  },
  {
    code: 'RCB',
    name: 'Royal Challengers Bengaluru',
    color: '#B91C1C',
    players: [
      'Virat Kohli',
      'Faf du Plessis',
      'Rajat Patidar',
      'Glenn Maxwell',
      'Cameron Green',
      'Dinesh Karthik',
      'Mahipal Lomror',
      'Swapnil Singh',
      'Mohammed Siraj',
      'Yash Dayal',
      'Lockie Ferguson'
    ],
    bowlers: [
      'Mohammed Siraj',
      'Yash Dayal',
      'Lockie Ferguson',
      'Glenn Maxwell',
      'Cameron Green',
      'Swapnil Singh'
    ]
  },
  {
    code: 'KKR',
    name: 'Kolkata Knight Riders',
    color: '#3B235D',
    players: [
      'Phil Salt',
      'Sunil Narine',
      'Angkrish Raghuvanshi',
      'Shreyas Iyer',
      'Venkatesh Iyer',
      'Rinku Singh',
      'Andre Russell',
      'Ramandeep Singh',
      'Mitchell Starc',
      'Harshit Rana',
      'Varun Chakaravarthy'
    ],
    bowlers: [
      'Mitchell Starc',
      'Harshit Rana',
      'Sunil Narine',
      'Varun Chakaravarthy',
      'Andre Russell'
    ]
  }
];

const TEAM_MAP = Object.fromEntries(PRESET_TEAMS.map((team) => [team.code, team]));

const FORMAT_PRESETS = [
  { format: 'T2', oversLimit: 2, label: 'T2 · 2 overs' },
  { format: 'T5', oversLimit: 5, label: 'T5 · 5 overs' },
  { format: 'T6', oversLimit: 6, label: 'T6 · 6 overs' },
  { format: 'T10', oversLimit: 10, label: 'T10 · 10 overs' }
];

const VENUE_PRESETS = [
  { label: 'Bengaluru', value: 'M. Chinnaswamy Stadium, Bengaluru' },
  { label: 'Wankhede', value: 'Wankhede Stadium, Mumbai' },
  { label: 'MCG', value: 'Melbourne Cricket Ground, Melbourne' },
  { label: "Lord's", value: "Lord's Cricket Ground, London" },
  { label: 'Eden Gardens', value: 'Eden Gardens, Kolkata' },
  { label: 'Chepauk', value: 'M. A. Chidambaram Stadium, Chennai' }
];

const DEFAULT_TEAM_A = 'ENG';
const DEFAULT_TEAM_B = 'SA';
const DEFAULT_FORMAT = 'T6';
const DEFAULT_OVERS = 6;
const DEFAULT_VENUE = 'M. Chinnaswamy Stadium, Bengaluru';
const DEFAULT_INTERVAL_MS = 2500;

export default function CreateMatchModal({ isOpen, onClose, onCreate }) {
  const [teamACode, setTeamACode] = useState(DEFAULT_TEAM_A);
  const [teamBCode, setTeamBCode] = useState(DEFAULT_TEAM_B);
  const [format, setFormat] = useState(DEFAULT_FORMAT);
  const [oversLimit, setOversLimit] = useState(DEFAULT_OVERS);
  const [venue, setVenue] = useState(DEFAULT_VENUE);
  const [titleInput, setTitleInput] = useState('');
  const [titleEdited, setTitleEdited] = useState(false);
  const [battingFirst, setBattingFirst] = useState('A');
  const [simulatorEnabled, setSimulatorEnabled] = useState(true);
  const [ballIntervalMs, setBallIntervalMs] = useState(String(DEFAULT_INTERVAL_MS));
  const [isLooping, setIsLooping] = useState(false);
  const [showSquads, setShowSquads] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const teamASelectRef = useRef(null);

  const teamA = TEAM_MAP[teamACode] || PRESET_TEAMS[0];
  const teamB = TEAM_MAP[teamBCode] || PRESET_TEAMS[1];

  const autoTitle = useMemo(
    () => `${teamA.code} vs ${teamB.code} · ${format} Live`,
    [teamA.code, teamB.code, format]
  );

  const resolvedTitle = titleEdited ? titleInput : autoTitle;

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setSubmitting(false);
    setShowSquads(false);
    setTitleEdited(false);
    setTitleInput('');
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !submitting) {
        onClose?.();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, submitting]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const focusTimer = window.setTimeout(() => {
      teamASelectRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(focusTimer);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleClose = () => {
    if (submitting) return;
    onClose?.();
  };

  const handleSwapTeams = () => {
    setTeamACode(teamBCode);
    setTeamBCode(teamACode);
    setBattingFirst((prev) => (prev === 'A' ? 'B' : 'A'));
    if (error) setError('');
  };

  const handleTeamAChange = (nextCode) => {
    if (nextCode === teamBCode) return;
    setTeamACode(nextCode);
    if (error) setError('');
  };

  const handleTeamBChange = (nextCode) => {
    if (nextCode === teamACode) return;
    setTeamBCode(nextCode);
    if (error) setError('');
  };

  const handleFormatSelect = (preset) => {
    setFormat(preset.format);
    setOversLimit(preset.oversLimit);
    if (error) setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    if (!teamA || !teamB) {
      setError('Please select two valid preset teams.');
      return;
    }

    if (teamA.code === teamB.code) {
      setError('Team A and Team B must be different teams.');
      return;
    }

    const trimmedTitle = resolvedTitle.trim();
    if (trimmedTitle.length < 3 || trimmedTitle.length > 120) {
      setError('Match title must be between 3 and 120 characters.');
      return;
    }

    const trimmedVenue = venue.trim();
    if (trimmedVenue.length < 2 || trimmedVenue.length > 120) {
      setError('Venue must be between 2 and 120 characters.');
      return;
    }

    const parsedInterval = Number.parseInt(ballIntervalMs, 10);
    if (
      !Number.isFinite(parsedInterval) ||
      parsedInterval < 500 ||
      parsedInterval > 60000
    ) {
      setError('Ball interval must be between 500 and 60,000 ms.');
      return;
    }

    const payload = {
      title: trimmedTitle,
      shortTitle: `${teamA.code} vs ${teamB.code}`,
      format,
      venue: trimmedVenue,
      oversLimit: Number(oversLimit),
      teamA: {
        code: teamA.code,
        name: teamA.name,
        color: teamA.color,
        players: [...teamA.players],
        bowlers: [...teamA.bowlers]
      },
      teamB: {
        code: teamB.code,
        name: teamB.name,
        color: teamB.color,
        players: [...teamB.players],
        bowlers: [...teamB.bowlers]
      },
      battingFirst,
      status: 'live',
      simulatorEnabled: Boolean(simulatorEnabled),
      isLooping: Boolean(isLooping),
      ballIntervalMs: parsedInterval
    };

    setSubmitting(true);
    setError('');

    try {
      await onCreate?.(payload);
      onClose?.();
    } catch (err) {
      setError(
        err?.message || 'Could not create the match. Please check the fields and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const fieldClass =
    'block w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0052CC] focus:outline-none focus:ring-1 focus:ring-[#0052CC]/25 dark:border-[#2E2E2E] dark:bg-[#141414] dark:text-[#F5F5F5] dark:placeholder:text-[#64748B] dark:focus:border-[#F5F5F5] dark:focus:ring-white/20 disabled:opacity-60';

  const battingTeam = battingFirst === 'A' ? teamA : teamB;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
      role="presentation"
    >
      <div
        className="absolute inset-0 bg-[#0B1B32]/50 dark:bg-[#050A14]/75 backdrop-blur-[3px]"
        onClick={handleClose}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-match-modal-title"
        onClick={(event) => event.stopPropagation()}
        className="kb-panel relative z-10 flex w-full max-w-2xl max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)] flex-col overflow-hidden shadow-2xl shadow-slate-900/20 dark:shadow-black/60 animate-toast-in"
      >
        <div
          className="h-[3px] w-full shrink-0 bg-[#0052CC] dark:bg-[#F5F5F5]"
          aria-hidden="true"
        />

        {/* Modal header */}
        <div className="kb-header-row flex shrink-0 items-start justify-between gap-3 px-5 sm:px-6 py-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#0052CC] dark:text-[#F5F5F5]">
              Admin Match Desk
            </p>
            <h2
              id="create-match-modal-title"
              className="mt-0.5 text-lg font-bold tracking-[-0.02em] text-[#0F172A] dark:text-[#F5F5F5]"
            >
              Create New Match
            </h2>
            <p className="mt-0.5 text-xs kb-muted">
              Launch a live fixture with preset XI squads, bowlers, and simulator rules.
            </p>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            aria-label="Close create match modal"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg kb-muted transition-colors hover:bg-[#E2E8F0]/60 hover:text-[#0F172A] dark:hover:bg-[#262626] dark:hover:text-[#FFFFFF] disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable form body */}
        <form
          id="create-match-form"
          onSubmit={handleSubmit}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin px-5 sm:px-6 py-4 space-y-5">
            {/* Live matchup preview bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border kb-divider bg-[#F8FAFC] dark:bg-[#141414] px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex items-center gap-1.5">
                  <TeamFlag code={teamA.code} name={teamA.name} color={teamA.color} size="sm" />
                  <span className="text-sm font-bold text-[#0F172A] dark:text-[#F5F5F5]">
                    {teamA.code}
                  </span>
                </div>
                <span className="text-[11px] font-semibold uppercase tracking-wide kb-muted">
                  vs
                </span>
                <div className="flex items-center gap-1.5">
                  <TeamFlag code={teamB.code} name={teamB.name} color={teamB.color} size="sm" />
                  <span className="text-sm font-bold text-[#0F172A] dark:text-[#F5F5F5]">
                    {teamB.code}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs kb-secondary tabular">
                <span className="inline-flex items-center rounded-md border border-[#BFDBFE] dark:border-[#383838] bg-[#EFF4FC] dark:bg-[#222222] px-2 py-0.5 font-semibold text-[#0052CC] dark:text-[#F5F5F5]">
                  {format} · {oversLimit} ov
                </span>
                <span className="hidden sm:inline kb-muted">
                  {battingTeam.code} bats first
                </span>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                aria-live="assertive"
                className="flex items-start gap-2 rounded-lg border border-rose-200 border-l-[3px] border-l-rose-500 bg-rose-50/75 px-3 py-2.5 text-xs leading-snug text-rose-900 dark:border-[#2E2E2E] dark:border-l-rose-400 dark:bg-[#262626] dark:text-rose-200"
              >
                <AlertCircle
                  className="h-4 w-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400"
                  aria-hidden="true"
                />
                <span>{error}</span>
              </div>
            )}

            {/* Team selectors */}
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-end">
                <div className="space-y-1.5">
                  <label
                    htmlFor="create-match-team-a"
                    className="flex items-center justify-between text-xs font-semibold text-[#334155] dark:text-[#D4D4D4]"
                  >
                    <span>Team A</span>
                    <span className="inline-flex items-center gap-1.5 font-normal kb-muted">
                      <TeamFlag code={teamA.code} name={teamA.name} color={teamA.color} size="xs" />
                      {teamA.code}
                    </span>
                  </label>
                  <div className="relative flex items-center gap-2">
                    <div className="flex h-[38px] w-10 shrink-0 items-center justify-center rounded-lg border kb-divider bg-[#F8FAFC] dark:bg-[#141414]">
                      <TeamFlag code={teamA.code} name={teamA.name} color={teamA.color} size="sm" />
                    </div>
                    <select
                      ref={teamASelectRef}
                      id="create-match-team-a"
                      value={teamACode}
                      onChange={(e) => handleTeamAChange(e.target.value)}
                      disabled={submitting}
                      className={fieldClass}
                    >
                      {PRESET_TEAMS.map((team) => (
                        <option
                          key={team.code}
                          value={team.code}
                          disabled={team.code === teamBCode}
                        >
                          {team.name} ({team.code})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex justify-center sm:pb-0.5">
                  <button
                    type="button"
                    onClick={handleSwapTeams}
                    disabled={submitting}
                    title="Swap Team A and Team B"
                    aria-label="Swap Team A and Team B"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border kb-divider bg-white dark:bg-[#141414] kb-secondary transition-colors hover:border-[#0052CC]/50 hover:text-[#0052CC] dark:hover:border-[#737373]/50 dark:hover:text-[#FFFFFF] disabled:opacity-50"
                  >
                    <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="create-match-team-b"
                    className="flex items-center justify-between text-xs font-semibold text-[#334155] dark:text-[#D4D4D4]"
                  >
                    <span>Team B</span>
                    <span className="inline-flex items-center gap-1.5 font-normal kb-muted">
                      <TeamFlag code={teamB.code} name={teamB.name} color={teamB.color} size="xs" />
                      {teamB.code}
                    </span>
                  </label>
                  <div className="relative flex items-center gap-2">
                    <div className="flex h-[38px] w-10 shrink-0 items-center justify-center rounded-lg border kb-divider bg-[#F8FAFC] dark:bg-[#141414]">
                      <TeamFlag code={teamB.code} name={teamB.name} color={teamB.color} size="sm" />
                    </div>
                    <select
                      id="create-match-team-b"
                      value={teamBCode}
                      onChange={(e) => handleTeamBChange(e.target.value)}
                      disabled={submitting}
                      className={fieldClass}
                    >
                      {PRESET_TEAMS.map((team) => (
                        <option
                          key={team.code}
                          value={team.code}
                          disabled={team.code === teamACode}
                        >
                          {team.name} ({team.code})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Collapsible XI & Bowlers preview */}
              <div>
                <button
                  type="button"
                  onClick={() => setShowSquads((prev) => !prev)}
                  aria-expanded={showSquads}
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0052CC] dark:text-[#F5F5F5] hover:underline"
                >
                  {showSquads ? (
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {showSquads ? 'Hide' : 'Preview'} preset XI squads (11 players each)
                </button>

                {showSquads && (
                  <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border kb-divider bg-[#F8FAFC] dark:bg-[#141414] p-3">
                    {[teamA, teamB].map((team) => {
                      const bowlerSet = new Set(team.bowlers);
                      return (
                        <div key={team.code} className="space-y-1.5">
                          <div className="flex items-center justify-between border-b kb-divider pb-1.5">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                              <TeamFlag
                                code={team.code}
                                name={team.name}
                                color={team.color}
                                size="xs"
                              />
                              {team.name}
                            </span>
                            <span className="text-[11px] kb-muted tabular">
                              {team.bowlers.length} bowlers
                            </span>
                          </div>
                          <ol className="grid grid-cols-1 gap-0.5 text-[11px] kb-secondary">
                            {team.players.map((player, idx) => (
                              <li
                                key={player}
                                className="flex items-center justify-between gap-2"
                              >
                                <span className="truncate">
                                  <span className="inline-block w-4 tabular kb-muted">
                                    {idx + 1}.
                                  </span>
                                  {player}
                                </span>
                                {bowlerSet.has(player) && (
                                  <span className="shrink-0 rounded px-1 py-px text-[10px] font-semibold bg-[#EFF4FC] text-[#0052CC] dark:bg-[#222222] dark:text-[#F5F5F5]">
                                    Bowl
                                  </span>
                                )}
                              </li>
                            ))}
                          </ol>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Format & Overs + Batting First */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-[#334155] dark:text-[#D4D4D4]">
                  Format &amp; Overs Limit
                </span>
                <div
                  role="group"
                  aria-label="Match format and overs limit"
                  className="grid grid-cols-4 gap-1.5"
                >
                  {FORMAT_PRESETS.map((preset) => {
                    const active =
                      format === preset.format && Number(oversLimit) === preset.oversLimit;
                    return (
                      <button
                        key={preset.format}
                        type="button"
                        disabled={submitting}
                        aria-pressed={active}
                        onClick={() => handleFormatSelect(preset)}
                        className={`rounded-lg border px-2 py-2 text-center transition-colors disabled:opacity-60 ${
                          active
                            ? 'border-[#0052CC] bg-[#0052CC] text-white dark:border-[#F5F5F5] dark:bg-[#F5F5F5] dark:text-[#111111]'
                            : 'border-[#CBD5E1] bg-white text-[#334155] hover:border-[#0052CC]/60 hover:bg-[#EFF4FC] dark:border-[#2E2E2E] dark:bg-[#141414] dark:text-[#D4D4D4] dark:hover:border-[#737373]/60 dark:hover:bg-[#262626]'
                        }`}
                      >
                        <div className="text-xs font-bold leading-none">{preset.format}</div>
                        <div
                          className={`mt-1 text-[10px] leading-none tabular ${
                            active ? 'text-white/85' : 'kb-muted'
                          }`}
                        >
                          {preset.oversLimit} ov
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-[#334155] dark:text-[#D4D4D4]">
                  Batting First
                </span>
                <div
                  role="group"
                  aria-label="Team batting first"
                  className="grid grid-cols-2 gap-1.5"
                >
                  {[
                    { key: 'A', team: teamA },
                    { key: 'B', team: teamB }
                  ].map(({ key, team }) => {
                    const active = battingFirst === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        disabled={submitting}
                        aria-pressed={active}
                        onClick={() => setBattingFirst(key)}
                        className={`flex items-center justify-center gap-2 rounded-lg border px-2.5 py-2.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
                          active
                            ? 'border-[#0052CC] bg-[#EFF4FC] text-[#0052CC] dark:border-[#F5F5F5] dark:bg-[#222222] dark:text-[#F5F5F5]'
                            : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC] dark:border-[#2E2E2E] dark:bg-[#141414] dark:text-[#D4D4D4] dark:hover:bg-[#262626]'
                        }`}
                      >
                        <TeamFlag
                          code={team.code}
                          name={team.name}
                          color={team.color}
                          size="xs"
                        />
                        <span>{team.code}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Match Title */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="create-match-title"
                  className="text-xs font-semibold text-[#334155] dark:text-[#D4D4D4]"
                >
                  Match Title
                </label>
                {titleEdited && (
                  <button
                    type="button"
                    onClick={() => {
                      setTitleEdited(false);
                      setTitleInput('');
                    }}
                    className="text-[11px] font-medium text-[#0052CC] dark:text-[#F5F5F5] hover:underline"
                  >
                    Reset to auto ({autoTitle})
                  </button>
                )}
              </div>
              <input
                id="create-match-title"
                type="text"
                required
                minLength={3}
                maxLength={120}
                disabled={submitting}
                value={resolvedTitle}
                onChange={(e) => {
                  setTitleEdited(true);
                  setTitleInput(e.target.value);
                  if (error) setError('');
                }}
                placeholder={autoTitle}
                className={fieldClass}
              />
            </div>

            {/* Venue */}
            <div className="space-y-2">
              <label
                htmlFor="create-match-venue"
                className="flex items-center gap-1.5 text-xs font-semibold text-[#334155] dark:text-[#D4D4D4]"
              >
                <MapPin className="h-3.5 w-3.5 kb-muted" aria-hidden="true" />
                Venue
              </label>
              <input
                id="create-match-venue"
                type="text"
                required
                minLength={2}
                maxLength={120}
                disabled={submitting}
                value={venue}
                onChange={(e) => {
                  setVenue(e.target.value);
                  if (error) setError('');
                }}
                placeholder={DEFAULT_VENUE}
                className={fieldClass}
              />
              <div className="flex flex-wrap gap-1.5">
                {VENUE_PRESETS.map((preset) => {
                  const selected = venue.trim() === preset.value;
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setVenue(preset.value);
                        if (error) setError('');
                      }}
                      className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-60 ${
                        selected
                          ? 'border-[#0052CC]/50 bg-[#EFF4FC] text-[#0052CC] dark:border-[#F5F5F5]/50 dark:bg-[#222222] dark:text-[#F5F5F5]'
                          : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A] dark:border-[#2E2E2E] dark:bg-[#141414] dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Simulator settings card */}
            <div className="rounded-lg border kb-divider bg-[#F8FAFC] dark:bg-[#141414] p-3.5 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                <SlidersHorizontal
                  className="h-3.5 w-3.5 text-[#0052CC] dark:text-[#F5F5F5]"
                  aria-hidden="true"
                />
                Simulator Settings
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px] gap-3 items-start">
                <div className="space-y-2.5">
                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={simulatorEnabled}
                      disabled={submitting}
                      onChange={(e) => setSimulatorEnabled(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] text-[#0052CC] focus:ring-[#0052CC] dark:border-[#334155] dark:bg-[#1A1A1A]"
                    />
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                        Auto-Simulator Enabled
                      </span>
                      <span className="block text-[11px] kb-muted">
                        Automatically bowl deliveries after creating the match.
                      </span>
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isLooping}
                      disabled={submitting}
                      onChange={(e) => setIsLooping(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] text-[#0052CC] focus:ring-[#0052CC] dark:border-[#334155] dark:bg-[#1A1A1A]"
                    />
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                        Loop Match Continuously
                      </span>
                      <span className="block text-[11px] kb-muted">
                        Start a new cycle automatically when both innings finish.
                      </span>
                    </span>
                  </label>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="create-match-interval"
                    className="block text-xs font-semibold text-[#334155] dark:text-[#D4D4D4]"
                  >
                    Ball Interval (ms)
                  </label>
                  <input
                    id="create-match-interval"
                    type="number"
                    min={500}
                    max={60000}
                    step={250}
                    required
                    disabled={submitting}
                    value={ballIntervalMs}
                    onChange={(e) => {
                      setBallIntervalMs(e.target.value);
                      if (error) setError('');
                    }}
                    className={`${fieldClass} tabular`}
                  />
                  <p className="text-[10px] kb-muted tabular">500 – 60,000 ms</p>
                </div>
              </div>
            </div>
          </div>

          {/* Sticky modal footer */}
          <div className="flex shrink-0 items-center justify-between gap-3 border-t kb-divider bg-[#F8FAFC] dark:bg-[#1F1F1F] px-5 sm:px-6 py-3.5">
            <p className="hidden sm:block text-[11px] kb-muted truncate">
              Status starts <span className="font-semibold text-[#0F172A] dark:text-[#F5F5F5]">LIVE</span> ·{' '}
              {teamA.code} vs {teamB.code} ({format})
            </p>

            <div className="flex w-full sm:w-auto items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleClose}
                disabled={submitting}
                className="inline-flex items-center justify-center rounded-lg border border-[#CBD5E1] dark:border-[#333333] bg-white dark:bg-[#1A1A1A] px-3.5 py-2 text-xs font-semibold text-[#334155] dark:text-[#D4D4D4] hover:bg-[#F1F5F9] dark:hover:bg-[#262626] transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="kb-btn-primary inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Creating Match…
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Create Live Match
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
