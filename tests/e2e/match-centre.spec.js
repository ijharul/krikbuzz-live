import { expect, test } from '@playwright/test';

function trackErrors(page) {
  const consoleErrors = [];
  const failedRequests = [];

  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (/fonts\.googleapis\.com|fonts\.gstatic\.com|favicon/i.test(text)) return;
    consoleErrors.push(text);
  });

  page.on('pageerror', (err) => {
    consoleErrors.push(`pageerror: ${err.message}`);
  });

  page.on('response', (res) => {
    if (res.status() < 400) return;
    const url = res.url();
    if (url.includes('/api/') || url.includes('/assets/')) {
      failedRequests.push(`${res.status()} ${url}`);
    }
  });

  return {
    assertClean() {
      expect(consoleErrors, `Unexpected console errors:\n${consoleErrors.join('\n')}`).toEqual([]);
      expect(failedRequests, `Unexpected failed requests:\n${failedRequests.join('\n')}`).toEqual([]);
    }
  };
}

async function getCommentaryCount(page) {
  const text = (await page.locator('#commentary-tab-all').innerText()).trim();
  const match = text.match(/(\d+)\s*$/);
  return match ? Number(match[1]) : 0;
}

async function getStreamSeq(streamSection) {
  const text = (await streamSection.getByText(/seq #\d+/).innerText()).trim();
  const match = text.match(/seq #(\d+)/);
  return match ? Number(match[1]) : 0;
}

async function clickMainTab(page, isMobile, desktopName, mobileName = desktopName) {
  const tablist = page.getByRole('tablist', {
    name: isMobile ? 'Match sections' : 'Match views'
  });
  await tablist.getByRole('tab', { name: isMobile ? mobileName : desktopName }).click();
}

async function openAskTab(page, isMobile) {
  const tablist = page.getByRole('tablist', {
    name: isMobile ? 'Match sections' : 'Fan features'
  });
  await tablist.getByRole('tab', { name: 'Ask' }).click();
}

test('live feed progression, theme, commentary language, scorecard, graphs, and squads', async ({ page }, testInfo) => {
  const isMobile = testInfo.project.name === 'mobile';
  const errors = trackErrors(page);

  await page.goto('/');

  const scoreboard = page.getByRole('region', { name: 'Live match scoreboard' });
  await expect(scoreboard).toBeVisible();
  await expect(scoreboard.getByText('India', { exact: true })).toBeVisible();
  await expect(scoreboard.getByText('Australia', { exact: true })).toBeVisible();

  await expect.poll(() => getCommentaryCount(page), { timeout: 15_000 }).toBeGreaterThan(0);
  const initialCount = await getCommentaryCount(page);
  await expect.poll(() => getCommentaryCount(page), { timeout: 15_000 }).not.toBe(initialCount);

  // Light / Dark mode toggle
  const html = page.locator('html');
  await expect(html).not.toHaveClass(/\bdark\b/);
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await expect(html).toHaveClass(/\bdark\b/);
  await page.getByRole('button', { name: 'Switch to light theme' }).click();
  await expect(html).not.toHaveClass(/\bdark\b/);

  // Commentary EN <-> Hinglish toggle
  const langGroup = page.getByRole('group', { name: 'Commentary language' });
  await expect(langGroup).toBeVisible();
  const hinglishBtn = langGroup.getByRole('button', { name: 'Hinglish' });
  const enBtn = langGroup.getByRole('button', { name: 'EN' });
  await hinglishBtn.click();
  await expect(hinglishBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#commentary-panel ol li').first()).toBeVisible();
  await enBtn.click();
  await expect(enBtn).toHaveAttribute('aria-pressed', 'true');

  // Scorecard tab
  await clickMainTab(page, isMobile, 'Scorecard');
  const scorecardRegion = page.getByRole('region', { name: 'Full match scorecard' });
  await expect(scorecardRegion).toBeVisible();
  await expect(scorecardRegion.getByRole('columnheader', { name: 'Batter' })).toBeVisible();
  await expect(scorecardRegion.getByRole('columnheader', { name: 'Bowler' })).toBeVisible();

  // Graphs tab
  await clickMainTab(page, isMobile, 'Match Graphs', 'Graphs');
  await expect(page.getByRole('heading', { name: 'Momentum · Win Probability' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Shot Wheel · Scoring Rays' })).toBeVisible();

  const shotFilterGroup = page.getByRole('group', { name: 'Filter shot wheel deliveries' });
  const boundariesBtn = shotFilterGroup.getByRole('button', { name: '4s & 6s' });
  const allShotsBtn = shotFilterGroup.getByRole('button', { name: 'All' });
  await boundariesBtn.click();
  await expect(boundariesBtn).toHaveAttribute('aria-pressed', 'true');
  await allShotsBtn.click();
  await expect(allShotsBtn).toHaveAttribute('aria-pressed', 'true');

  // Squads tab
  await clickMainTab(page, isMobile, 'Squads');
  const matchInfo = page.getByRole('region', { name: 'Match information' });
  await expect(matchInfo.getByText('Wankhede Stadium, Mumbai')).toBeVisible();

  errors.assertClean();
});

test('Ask the Match returns grounded answers and refuses out-of-scope questions', async ({ page }, testInfo) => {
  const isMobile = testInfo.project.name === 'mobile';
  const errors = trackErrors(page);

  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Live match scoreboard' })).toBeVisible();
  await expect.poll(() => getCommentaryCount(page), { timeout: 15_000 }).toBeGreaterThan(0);

  await openAskTab(page, isMobile);

  const askInput = page.locator('#ask-match-input');
  const askSubmit = page.getByRole('button', { name: 'Ask match question' });
  const askLog = page.getByRole('log', { name: 'Match Q&A conversation' });

  // Grounded in-scope question
  await askInput.fill('Who is the top scorer?');
  await askSubmit.click();
  const verifiedBadge = askLog.getByText('Verified from scorecard');
  await expect(verifiedBadge).toBeVisible({ timeout: 15_000 });
  const answerParagraph = verifiedBadge.locator('xpath=ancestor::div[2]').locator('p').first();
  await expect(answerParagraph).toBeVisible();
  expect((await answerParagraph.innerText()).trim().length).toBeGreaterThan(5);

  // Out-of-scope question refusal
  await askInput.fill('What is the weather in Mumbai?');
  await askSubmit.click();
  await expect(
    askLog.getByText(/only answers from this match's recorded stats|strictly grounded/i).first()
  ).toBeVisible({ timeout: 15_000 });

  errors.assertClean();
});

test('desktop demo fan sign-in unlocks Predict & Chat chips, and 5s disconnect replays live balls', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Desktop right rail and Stream & Replay sidebar test');
  test.setTimeout(45_000);
  const errors = trackErrors(page);

  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Live match scoreboard' })).toBeVisible();

  // Sign in via Try Demo Fan in right rail (PredictionsPanel)
  const predictionSection = page.getByRole('region', { name: 'Over Prediction' });
  await predictionSection.getByRole('button', { name: 'Try Demo Fan' }).click();

  await expect(page.getByRole('button', { name: /profile menu/i })).toBeVisible();
  await expect(predictionSection.getByRole('button', { name: 'Sign in to play' })).toHaveCount(0);
  await expect(predictionSection.getByRole('radio', { name: /0-5/ })).toBeEnabled({ timeout: 15_000 });
  await expect(predictionSection.getByRole('button', { name: 'Lock Pick' })).toBeVisible();

  // Check Chat quick-cheer chips unlock after sign-in
  await page.getByRole('tablist', { name: 'Fan features' }).getByRole('tab', { name: 'Chat' }).click();
  const cheerGroup = page.getByRole('group', { name: 'Quick cheer messages' });
  await expect(cheerGroup).toBeVisible();
  for (const label of ['SIX!', 'What a ball!', 'WICKET!', 'Great spell!']) {
    await expect(cheerGroup.getByRole('button', { name: label })).toBeVisible();
  }

  // Test 5s disconnect & reconnect replay in Stream & Replay
  const streamSection = page.getByRole('region', { name: 'Stream and replay status' });
  await expect(streamSection.getByText('Live', { exact: true })).toBeVisible();
  await expect.poll(() => getStreamSeq(streamSection), { timeout: 15_000 }).toBeGreaterThan(0);
  const seqBeforeDisconnect = await getStreamSeq(streamSection);
  await expect.poll(() => getStreamSeq(streamSection), { timeout: 15_000 }).not.toBe(seqBeforeDisconnect);

  await streamSection.getByRole('button', { name: 'Test 5s disconnect' }).click();
  await expect(streamSection.getByRole('button', { name: /Reconnecting in \d+s/ })).toBeVisible();

  await expect(streamSection.getByText('Live', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(streamSection.getByText(/Synced \+\d+/)).toBeVisible({ timeout: 10_000 });

  errors.assertClean();
});

test('mobile viewport has zero horizontal overflow and custom match switcher works', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'Mobile 390x844 layout and match switcher test');
  const errors = trackErrors(page);

  await page.goto('/');
  const scoreboard = page.getByRole('region', { name: 'Live match scoreboard' });
  await expect(scoreboard).toBeVisible();

  const switcher = page.getByRole('button', { name: 'Select match' });
  await expect(switcher).toContainText('IND vs AUS');

  const hasNoOverflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  expect(await hasNoOverflow()).toBe(true);

  await switcher.click();
  const listbox = page.getByRole('listbox', { name: 'Matches' });
  await expect(listbox).toBeVisible();
  await expect(listbox.getByRole('option', { name: 'MI vs CSK' })).toBeVisible();
  await expect(listbox.getByRole('option', { name: 'ENG vs SA' })).toBeVisible();

  await listbox.getByRole('option', { name: 'MI vs CSK' }).click();
  await expect(switcher).toContainText('MI vs CSK');
  await expect(scoreboard.getByText('Mumbai Indians', { exact: true })).toBeVisible();
  expect(await hasNoOverflow()).toBe(true);

  await switcher.click();
  await expect(listbox).toBeVisible();
  await listbox.getByRole('option', { name: 'IND vs AUS' }).click();
  await expect(switcher).toContainText('IND vs AUS');
  await expect(scoreboard.getByText('India', { exact: true })).toBeVisible();
  expect(await hasNoOverflow()).toBe(true);

  errors.assertClean();
});

test('first-load offline PWA caches app shell and scorecard for offline reload', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Desktop first-load offline PWA caching test');

  const pageErrors = [];
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  await page.goto('/');

  const scoreboard = page.getByRole('region', { name: 'Live match scoreboard' });
  await expect(scoreboard).toBeVisible();
  await expect(scoreboard.getByText('India', { exact: true })).toBeVisible();
  await expect(scoreboard.getByText('Australia', { exact: true })).toBeVisible();

  await expect
    .poll(
      async () =>
        page.evaluate(async () => {
          if (!('serviceWorker' in navigator) || !('caches' in window)) {
            return { ready: false, hasIndex: false, hasAssetJs: false, hasDemoApi: false };
          }
          const registration = await navigator.serviceWorker.ready;
          const cacheNames = await caches.keys();
          const cachedPaths = [];
          for (const name of cacheNames) {
            const cache = await caches.open(name);
            const keys = await cache.keys();
            for (const req of keys) {
              cachedPaths.push(new URL(req.url).pathname);
            }
          }
          return {
            ready: Boolean(registration?.active),
            hasIndex: cachedPaths.includes('/index.html'),
            hasAssetJs: cachedPaths.some((p) => p.startsWith('/assets/') && p.endsWith('.js')),
            hasDemoApi: cachedPaths.includes('/api/matches/demo')
          };
        }),
      { timeout: 15_000 }
    )
    .toEqual({
      ready: true,
      hasIndex: true,
      hasAssetJs: true,
      hasDemoApi: true
    });

  await page.context().setOffline(true);
  try {
    await page.reload({ waitUntil: 'domcontentloaded' });

    const offlineScoreboard = page.getByRole('region', { name: 'Live match scoreboard' });
    await expect(offlineScoreboard).toBeVisible();
    await expect(offlineScoreboard.getByText('India', { exact: true })).toBeVisible();
    await expect(offlineScoreboard.getByText('Australia', { exact: true })).toBeVisible();
    expect(pageErrors, `Unexpected page errors while offline:\n${pageErrors.join('\n')}`).toEqual([]);
  } finally {
    await page.context().setOffline(false);
  }
});

test('voice Ask the Match transcribes microphone input and reads grounded answer aloud', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Desktop voice input and speech synthesis verification');
  const errors = trackErrors(page);

  await page.addInitScript(() => {
    window.__spokenTexts = [];
    class MockSpeechRecognition {
      start() {
        this.onstart?.();
        setTimeout(() => {
          this.onresult?.({
            resultIndex: 0,
            results: [{ isFinal: true, 0: { transcript: 'Who is the top scorer?' } }]
          });
          this.onend?.();
        }, 60);
      }
      stop() {}
    }
    window.SpeechRecognition = MockSpeechRecognition;
    window.webkitSpeechRecognition = MockSpeechRecognition;
    window.SpeechSynthesisUtterance = class MockUtterance {
      constructor(text) {
        this.text = text;
        this.lang = 'en-US';
        this.rate = 1;
      }
    };
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        cancel() {},
        speak(utterance) {
          window.__spokenTexts.push(utterance?.text || '');
          setTimeout(() => utterance?.onend?.(), 20);
        }
      }
    });
  });

  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Live match scoreboard' })).toBeVisible();
  await expect.poll(() => getCommentaryCount(page), { timeout: 15_000 }).toBeGreaterThan(0);

  await openAskTab(page, false);
  await page.getByRole('button', { name: 'Ask with voice microphone' }).click();

  const askLog = page.getByRole('log', { name: 'Match Q&A conversation' });
  await expect(askLog.getByText('Who is the top scorer?')).toBeVisible({ timeout: 10_000 });
  await expect(askLog.getByText('Verified from scorecard')).toBeVisible({ timeout: 15_000 });

  await askLog.getByRole('button', { name: 'Read answer aloud' }).first().click();
  const spoken = await page.evaluate(() => window.__spokenTexts);
  expect(spoken.length).toBe(1);
  expect(spoken[0].trim().length).toBeGreaterThan(5);

  errors.assertClean();
});
