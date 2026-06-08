const { test, expect } = require('@playwright/test');

const AUDIO_STUB = `
  window.AudioContext = class MockAudioContext {
    constructor() { this.destination = {}; this.currentTime = 0; this.state = 'running'; }
    createOscillator() {
      return {
        type: '',
        frequency: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
        connect: () => {},
        start: () => {},
        stop: () => {}
      };
    }
    createGain() {
      return {
        gain: {
          setValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
          linearRampToValueAtTime: () => {}
        },
        connect: () => {},
        disconnect: () => {}
      };
    }
    close() {}
  };
  window.webkitAudioContext = window.AudioContext;
`;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(AUDIO_STUB);
  await page.addInitScript(() => { localStorage.clear(); });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
});

test('01 페이지 로드 — 제목과 건반 표시', async ({ page }) => {
  await expect(page.locator('[data-testid="app"]')).toBeVisible();
  await expect(page.locator('h1')).toContainText('실로폰');
  await expect(page.locator('[data-testid="xylophone-btn"]')).toBeVisible();
  await expect(page.locator('[data-testid="marimba-btn"]')).toBeVisible();
  await expect(page.locator('[data-testid="record-btn"]')).toBeVisible();
});

test('02 8개 건반이 모두 표시되고 첫 건반 색상 확인', async ({ page }) => {
  for (let i = 0; i < 8; i++) {
    await expect(page.locator(`[data-testid="key-${i}"]`)).toBeVisible();
  }
  const style = await page.locator('[data-testid="key-0"]').getAttribute('style');
  // 브라우저가 hex를 rgb(255, 71, 87)로 변환
  expect(style).toMatch(/FF4757|255,\s*71,\s*87/);
});

test('03 건반 클릭으로 음 재생 (오류 없음)', async ({ page }) => {
  await page.evaluate(() => window.__playNote(0));
  await page.evaluate(() => window.__playNote(7));
  // 에러 없이 실행되면 성공
  await expect(page.locator('[data-testid="key-0"]')).toBeVisible();
});

test('04 실로폰/마림바 모드 전환', async ({ page }) => {
  let mode = await page.evaluate(() => window.__getMode());
  expect(mode).toBe('xylophone');

  await page.locator('[data-testid="marimba-btn"]').click();
  mode = await page.evaluate(() => window.__getMode());
  expect(mode).toBe('marimba');
  await expect(page.locator('[data-testid="marimba-btn"]')).toHaveClass(/active/);

  await page.locator('[data-testid="xylophone-btn"]').click();
  mode = await page.evaluate(() => window.__getMode());
  expect(mode).toBe('xylophone');
});

test('05 키보드 단축키로 음 재생 및 녹음 확인', async ({ page }) => {
  await page.evaluate(() => window.__startRecording());
  await page.locator('body').press('a');
  await page.locator('body').press('s');
  await page.evaluate(() => window.__stopRecording());
  const rec = await page.evaluate(() => window.__getRecording());
  expect(rec.length).toBeGreaterThanOrEqual(1);
  expect(rec[0].noteIndex).toBe(0); // 'a' = 도(C4) = index 0
});

test('06 녹음 시작→음 재생→중지→녹음 데이터 확인', async ({ page }) => {
  await page.evaluate(() => {
    window.__startRecording();
    window.__playNote(2); // 미
    window.__playNote(4); // 솔
    window.__stopRecording();
  });
  const rec = await page.evaluate(() => window.__getRecording());
  expect(rec.length).toBe(2);
  expect(rec[0].noteIndex).toBe(2);
  expect(rec[1].noteIndex).toBe(4);
});

test('07 저장 슬롯 — 저장 후 슬롯 활성화 확인', async ({ page }) => {
  await page.evaluate(() => {
    window.__startRecording();
    window.__playNote(0);
    window.__stopRecording();
    window.__saveSlot(0);
  });
  const slots = await page.evaluate(() => window.__getSavedSlots());
  expect(slots[0]).toBe(true);
  await expect(page.locator('[data-testid="save-slot-0"]')).toHaveClass(/has-data/);
});

test('08 따라 치기 모드 — 패널 표시 및 진행 상태 확인', async ({ page }) => {
  await expect(page.locator('[data-testid="guide-panel"]')).not.toBeVisible();

  await page.evaluate(() => window.__startGuide(0)); // 나비야

  await expect(page.locator('[data-testid="guide-panel"]')).toBeVisible();

  const state = await page.evaluate(() => window.__getGuideState());
  expect(state.active).toBe(true);
  expect(state.songIndex).toBe(0);
  expect(state.currentStep).toBe(0);

  const prog = await page.locator('[data-testid="guide-progress"]').textContent();
  expect(prog).toMatch(/1 \/ \d+/);

  await page.evaluate(() => window.__stopGuide());
  await expect(page.locator('[data-testid="guide-panel"]')).not.toBeVisible();
});

test('09 볼륨 슬라이더 변경', async ({ page }) => {
  const slider = page.locator('[data-testid="volume-slider"]');
  await expect(slider).toBeVisible();
  await slider.evaluate(el => {
    el.value = '30';
    el.dispatchEvent(new Event('input'));
  });
  const val = await slider.inputValue();
  expect(val).toBe('30');
});

test('10 레이블 토글 — 계이름↔음이름 전환', async ({ page }) => {
  const btn = page.locator('[data-testid="label-toggle"]');
  await expect(btn).toContainText('음이름');

  await btn.click();
  await expect(btn).toContainText('계이름');

  // 음이름 모드: 첫 번째 건반 메인 레이블이 'C4'
  const mainLabel = await page.locator('[data-testid="key-0"] .key-main').textContent();
  expect(mainLabel).toBe('C4');

  await btn.click();
  await expect(btn).toContainText('음이름');
  const solfegeLabel = await page.locator('[data-testid="key-0"] .key-main').textContent();
  expect(solfegeLabel).toBe('도');
});
