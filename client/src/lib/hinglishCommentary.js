function cleanText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function toFiniteNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function pickTemplate(templates, seq) {
  const index = Math.floor(Math.abs(Number(seq) || 0)) % templates.length;
  return templates[index];
}

function buildScoreSnippet(ball) {
  const teamRuns = toFiniteNumber(ball.teamRuns);
  const teamWickets = toFiniteNumber(ball.teamWickets);
  if (teamRuns === null || teamWickets === null) return '';

  const battingTeam = cleanText(ball.battingTeam);
  const oversText = cleanText(ball.oversText);
  const teamPart = battingTeam ? `${battingTeam} ` : '';
  const oversPart = oversText ? ` (${oversText})` : '';
  return `${teamPart}${teamRuns}/${teamWickets}${oversPart}.`;
}

function buildWicketLine(ball, { striker, bowler, fielder, dismissed, seq }) {
  const wicketType = cleanText(ball.wicketType).toLowerCase().replace(/\s+/g, '');

  if (wicketType === 'caught') {
    const templates = fielder
      ? [
          `Bada jhatka! ${dismissed} ne hawa mein khel diya aur ${fielder} ne aasaan catch lapak liya, ${bowler} ko badi kamyabi!`,
          `Seedha haathon mein! ${bowler} ki ball par ${dismissed} ka shot ${fielder} ne safe catch pakad liya.`,
          `Wicket gir gaya! ${dismissed} timing miss kar gaye aur ${fielder} ne catch mein koi galti nahi ki, pavilion wapsi.`
        ]
      : [
          `Bada jhatka! ${dismissed} ne hawa mein khel diya aur catch out, ${bowler} ko badi kamyabi!`,
          `Wicket gir gaya! ${bowler} ki ball par ${dismissed} caught out ho kar wapas laut rahe hain.`,
          `Breakthrough! ${dismissed} ki paari yahan samapt, ${bowler} ne aham catch wicket nikala.`
        ];
    return pickTemplate(templates, seq);
  }

  if (wicketType === 'bowled') {
    return pickTemplate(
      [
        `Seedha wickets mein! ${bowler} ne ${dismissed} ko clean bowled kar diya, stumps bikhar gaye.`,
        `Kya ball thi! ${bowler} ki tez delivery ne ${dismissed} ka defense tod diya — clean bowled!`,
        `Timber! ${dismissed} bilkul beaten hue aur ${bowler} ko shaandaar bowled wicket mil gaya.`
      ],
      seq
    );
  }

  if (wicketType === 'lbw') {
    return pickTemplate(
      [
        `Zordar appeal aur umpire ki finger up! ${dismissed} LBW out, ${bowler} ko badi safalta.`,
        `Seedha pad par lagi ball! ${bowler} ki line ekdum sahi thi, ${dismissed} LBW out.`,
        `Plumb! ${dismissed} ne bat se miss kiya aur seedha wickets ke saamne LBW out, ${bowler} khush.`
      ],
      seq
    );
  }

  if (wicketType === 'runout') {
    const templates = fielder
      ? [
          `Mix-up hua crease par! ${fielder} ki tez throw ne ${dismissed} ko run out kar diya.`,
          `Afsosnaak run out! ${fielder} ne bijli si tezi dikhayi aur ${dismissed} crease se bahar reh gaye.`,
          `Bada jhatka, run out! ${fielder} ki accurate fielding ke aage ${dismissed} bach nahi paaye.`
        ]
      : [
          `Mix-up hua crease par aur ${dismissed} run out ho gaye!`,
          `Afsosnaak run out! ${dismissed} crease tak nahi pahunch paaye, bada wicket gir gaya.`,
          `Tez fielding ka nateeja, ${dismissed} run out ho kar wapas laut rahe hain.`
        ];
    return pickTemplate(templates, seq);
  }

  if (wicketType === 'stumped') {
    const templates = fielder
      ? [
          `Crease se bahar nikal gaye ${dismissed}! ${fielder} ne bijli si tezi se stumping kar di, ${bowler} ko wicket.`,
          `Shaandaar stumping! ${bowler} ne ${dismissed} ko chakma diya aur ${fielder} ne bails uda di.`,
          `Kamaal ki wicketkeeping! ${fielder} ne turant kaam tamaam kiya, ${dismissed} stumped out.`
        ]
      : [
          `Crease se bahar nikal gaye ${dismissed}! Tez stumping aur ${bowler} ko wicket mil gaya.`,
          `Shaandaar stumping! ${bowler} ne ${dismissed} ko chakma diya, bails ud gayi.`,
          `Stumped out! ${dismissed} crease mein wapas nahi laut paaye, ${bowler} ko badi kamyabi.`
        ];
    return pickTemplate(templates, seq);
  }

  return pickTemplate(
    [
      `Bada jhatka! ${dismissed} out ho kar wapas laut rahe hain, ${bowler} ko aham wicket.`,
      `Wicket mil gaya! ${bowler} ne badi safalta dilayi aur ${dismissed} ki paari samapt hui.`,
      `Breakthrough! ${bowler} ne dabaav banaya aur ${dismissed} ka wicket nikaal liya.`
    ],
    seq
  );
}

function buildHinglishLine(ball) {
  const striker = cleanText(ball.striker) || 'Batter';
  const bowler = cleanText(ball.bowler) || 'Bowler';
  const fielder = cleanText(ball.fielder);
  const dismissed = cleanText(ball.dismissedPlayer) || striker;
  const extraType = cleanText(ball.extraType).toLowerCase();
  const runsBat = toFiniteNumber(ball.runsBat);
  const extras = toFiniteNumber(ball.extras);
  const totalRuns = toFiniteNumber(ball.totalRuns);
  const seq = ball.seq;
  const isWicket = Boolean(ball.isWicket || ball.eventTag === 'WICKET');

  if (isWicket) {
    return buildWicketLine(ball, { striker, bowler, fielder, dismissed, seq });
  }

  if (extraType === 'wide') {
    const extraNote = extras !== null && extras > 1 ? ` (${extras} extra run)` : '';
    return pickTemplate(
      [
        `Line se bhatak gaye ${bowler}, wide ball${extraNote}! Extra delivery dobara dalni hogi.`,
        `Off-stump se bahar, umpire ne wide ball ka ishaara kiya${extraNote}. ${bowler} line sudharna chahenge.`,
        `Wide ball! ${bowler} apni line nahi pakad paaye${extraNote}, bonus run batting side ko.`
      ],
      seq
    );
  }

  if (extraType === 'noball') {
    if (runsBat !== null && runsBat > 0) {
      return pickTemplate(
        [
          `No ball par bhi run! ${bowler} ki galti aur ${striker} ne bat se ${runsBat} run nikaal liye.`,
          `Overstep kar gaye ${bowler}! No ball par ${striker} ne fayda uthaya, bat se ${runsBat} run aaye.`,
          `Siren baj gaya — no ball! ${striker} ne mauka nahi chhoda aur ${runsBat} run bator liye.`
        ],
        seq
      );
    }
    return pickTemplate(
      [
        `Line ke aage pair gaya ${bowler} ka, no ball! Ab free delivery ka intezaar.`,
        `No ball ka ishaara! ${bowler} ko yeh ball dobara daalni padegi, batting team ko bonus.`,
        `Galti kar baithe ${bowler}, no ball! ${striker} ko bonus run aur extra mauka.`
      ],
      seq
    );
  }

  if (extraType === 'bye') {
    const byeLabel = extras !== null && extras > 1 ? `${extras} bye run` : 'bye run';
    return pickTemplate(
      [
        `Batter miss hue aur ball keeper ke paas se nikal gayi, ${byeLabel} mil gaya.`,
        `Bat se sampark nahi hua, lekin daud kar ${byeLabel} bator liye gaye.`,
        `${bowler} ki ball par chook hui aur chupke se ${byeLabel} scoreboard mein jud gaya.`
      ],
      seq
    );
  }

  if (extraType === 'legbye') {
    const lbLabel = extras !== null && extras > 1 ? `${extras} leg bye run` : 'leg bye run';
    return pickTemplate(
      [
        `Pad se lag kar ball gap mein gayi, ${striker} ne ${lbLabel} le liya.`,
        `${bowler} ki ball seedhe pad par lagi aur tezi se daud kar ${lbLabel} mil gaya.`,
        `Bat nahi laga par smart running — batting team ko ${lbLabel} haasil hua.`
      ],
      seq
    );
  }

  if (ball.eventTag === 'SIX' || runsBat === 6) {
    return pickTemplate(
      [
        `Kamaal ka chakka! ${striker} ne ${bowler} ki ball seedhe boundary rope ke paar bhej di.`,
        `Shandaar shot! ${striker} ke bat se clean strike aur ball seedha stands mein — zabardast chakka.`,
        `Hawa mein aur door tak! ${bowler} par ${striker} ka karara prahaar, bada maximum!`
      ],
      seq
    );
  }

  if (ball.eventTag === 'FOUR' || runsBat === 4) {
    return pickTemplate(
      [
        `Kamaal ka chauka! ${striker} ne gap dhoondha aur ball tezi se boundary ke paar.`,
        `Khubsoorat timing! ${bowler} ki ball par ${striker} ka crisp shot, seedha boundary.`,
        `Tez outfield aur seedha chauka! ${striker} poore lay mein dikh rahe hain.`
      ],
      seq
    );
  }

  const effectiveRuns = runsBat !== null ? runsBat : totalRuns;

  if (totalRuns === 0 || (runsBat === 0 && (extras === null || extras === 0))) {
    return pickTemplate(
      [
        `Achhi ball ${bowler} ki! ${striker} ne sambhal kar khela, koi run nahi.`,
        `Solid defense! ${striker} ne ${bowler} ko respect di, dot ball.`,
        `Tight line ${bowler} ki! Dabaav bana hua hai, is ball par koi run nahi aaya.`
      ],
      seq
    );
  }

  if (effectiveRuns === 1 || totalRuns === 1) {
    return pickTemplate(
      [
        `Halke haathon se khela ${striker} ne aur aasaan single lekar strike rotate ki.`,
        `Gap mein push kiya aur tezi se single poora kiya, scoreboard chalta raha.`,
        `Smart batting ${striker} ki! ${bowler} ki ball par shaanti se single nikaala.`
      ],
      seq
    );
  }

  if (effectiveRuns === 2 || totalRuns === 2) {
    return pickTemplate(
      [
        `Achhi placement ${striker} ki! Tez daud kar double poora kiya.`,
        `Gap mein khela aur badhiya running ke saath double bator liya.`,
        `${bowler} ki ball par ${striker} ne placement dikhayi, comfortable double.`
      ],
      seq
    );
  }

  if (effectiveRuns === 3 || totalRuns === 3) {
    return pickTemplate(
      [
        `Tez running between the wickets! ${striker} ne triple poora kiya.`,
        `Deep gap mein khela, boundary ruk gayi par shaandaar triple mil gaya.`,
        `Fit running! ${striker} ne ${bowler} ki ball ko gap mein bhejkar triple nikaala.`
      ],
      seq
    );
  }

  if (totalRuns !== null && totalRuns > 0) {
    return pickTemplate(
      [
        `${striker} ne ${bowler} ki ball par ${totalRuns} run bator liye.`,
        `Is delivery se batting side ke khaate mein ${totalRuns} run jud gaye.`,
        `${bowler} ki ball khelkar ${striker} ne ${totalRuns} run poore kiye.`
      ],
      seq
    );
  }

  return pickTemplate(
    [
      `${bowler} ki ball par ${striker} ne sambhal kar khela.`,
      `Is delivery ke baad khel aage badh raha hai.`,
      `${striker} ne ${bowler} ki delivery ka saamna kiya.`
    ],
    seq
  );
}

export function formatBallCommentary(ball, lang = 'en') {
  if (!ball) return '';
  if (lang !== 'hinglish') {
    return typeof ball.commentary === 'string' ? ball.commentary.trim() : '';
  }

  const line = buildHinglishLine(ball);
  const scoreSnippet = buildScoreSnippet(ball);
  return scoreSnippet ? `${line} ${scoreSnippet}` : line;
}
