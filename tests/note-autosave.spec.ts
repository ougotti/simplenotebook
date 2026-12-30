import { expect, test, type Page } from '@playwright/test'
import { seedUserSettings } from './helpers/seedUserSettings'
import { appPath } from './helpers/paths'

test.beforeEach(async ({ page }) => {
  await seedUserSettings(page)
  await page.goto(appPath('/notes/new'))
})

test('自動保存を繰り返しても同じノートを編集できる', async ({ page }) => {
  const title = page.getByPlaceholder('ノートのタイトル')
  const body = page.locator('textarea')
  const status = page.getByRole('status')
  await title.fill('自動保存')
  await expect(status).toHaveText('保存済み')
  await body.fill('# 続き')
  await page.getByRole('textbox', { name: 'タグを追加' }).fill('仕事')
  await page.getByRole('textbox', { name: 'タグを追加' }).press('Enter')
  await expect(status).toHaveText('保存済み')
  await expect(page.getByTestId('note-card')).toHaveCount(1)
  await expect(body).toHaveValue('# 続き')
  await page.reload()
  await page.getByTestId('note-card').getByRole('button', { name: '編集' }).click()
  await expect(body).toHaveValue('# 続き')
  await expect(page.getByTestId('tag-chip')).toContainText('仕事')
  await body.fill('切り替え直前の編集')
  await page.getByRole('button', { name: '新しいノート' }).click()
  await expect(body).toHaveValue('')
  await page.getByTestId('note-card').getByRole('button', { name: '編集' }).click()
  await expect(body).toHaveValue('切り替え直前の編集')
})

test('保存失敗後は入力を保持し、再読み込みと再試行で復旧できる', async ({ page }) => {
  await page.evaluate(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      original.call(this, key, value)
      if (key === 'simplenotebook_notes') throw new Error('保存後に応答が途切れました')
    }
  })
  const body = page.locator('textarea')
  await body.fill('消さない下書き')
  await expect(page.getByRole('status')).toContainText('保存に失敗しました')
  await expect(body).toHaveValue('消さない下書き')
  await expect(page.getByRole('button', { name: '保存を再試行' })).toBeEnabled()
  await page.reload()
  await expect(body).toHaveValue('消さない下書き')
  await expect(page.getByRole('status')).toHaveText('保存済み')
  await expect(page.getByTestId('note-card')).toHaveCount(1)
})

test('空に戻した新規下書きは作成しない', async ({ page }) => {
  const body = page.locator('textarea')
  await body.fill('一時入力')
  await body.fill('')
  await page.waitForTimeout(1200)
  await expect(page.getByTestId('note-card')).toHaveCount(0)
})

async function openSameNote(page: Page) {
  await page.locator('textarea').fill('元の本文')
  await expect(page.getByRole('status')).toHaveText('保存済み')
  const other = await page.context().newPage()
  await other.goto(appPath('/notes/new'))
  await other.getByTestId('note-card').getByRole('button', { name: '編集' }).click()
  await expect(other.locator('textarea')).toHaveValue('元の本文')
  return other
}

test('別タブでタイトルだけ編集しても保存済みの本文を保持する', async ({ page }) => {
  const other = await openSameNote(page)
  await page.locator('textarea').fill('先に保存した本文')
  await expect(page.getByRole('status')).toHaveText('保存済み')
  await other.getByPlaceholder('ノートのタイトル').fill('別タブのタイトル')
  await expect(other.getByRole('status')).toHaveText('保存済み')
  await expect(other.locator('textarea')).toHaveValue('先に保存した本文')
  await page.reload()
  await page.getByTestId('note-card').getByRole('button', { name: '編集' }).click()
  await expect(page.getByPlaceholder('ノートのタイトル')).toHaveValue('別タブのタイトル')
  await expect(page.locator('textarea')).toHaveValue('先に保存した本文')
})

test('同じ本文の競合は下書きを残し、明示的に別ノートへ保存できる', async ({ page }) => {
  const other = await openSameNote(page)
  await page.locator('textarea').fill('先に保存した本文')
  await expect(page.getByRole('status')).toHaveText('保存済み')
  await other.locator('textarea').fill('競合した本文')
  await expect(other.getByRole('status')).toContainText('同じ項目に別の変更')
  await other.reload()
  await expect(other.getByRole('status')).toContainText('同じ項目に別の変更')
  await expect(other.locator('textarea')).toHaveValue('競合した本文')
  await other.getByRole('button', { name: 'この内容を別のノートに保存' }).click()
  await expect(other.getByRole('status')).toHaveText('保存済み')
  const contents = await other.evaluate(() =>
    JSON.parse(localStorage.getItem('simplenotebook_notes')!).map((note: { content: string }) => note.content))
  expect(contents.sort()).toEqual(['先に保存した本文', '競合した本文'].sort())
})

test('初回保存を待つ下書きを別タブが引き継がず、同時作成でも重複しない', async ({ page }) => {
  // Hold only this tab's debounce while the second tab mounts.
  await page.evaluate(() => {
    const schedule = window.setTimeout.bind(window)
    window.setTimeout = (callback, delay, ...args) => schedule(callback, delay === 1000 ? 60000 : delay, ...args)
  })
  await page.locator('textarea').fill('最初のタブ')
  const other = await page.context().newPage()
  await other.goto(appPath('/notes/new'))
  await expect(other.locator('textarea')).toBeEnabled()
  await expect(other.locator('textarea')).toHaveValue('')
  await other.locator('textarea').fill('別のタブ')
  await Promise.all([page.locator('button[type=submit]').click(), other.locator('button[type=submit]').click()])
  await expect(page.locator('textarea')).toHaveValue('')
  await expect(other.locator('textarea')).toHaveValue('')
  await page.reload()
  await expect(page.getByTestId('note-card')).toHaveCount(2)
  const contents = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('simplenotebook_notes')!).map((note: { content: string }) => note.content))
  expect(contents.sort()).toEqual(['最初のタブ', '別のタブ'].sort())
})


async function failNoteWrites(page: Page) {
  await page.evaluate(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'simplenotebook_notes') throw new Error('simulated save outage')
      original.call(this, key, value)
    }
  })
  await page.locator('textarea').fill('unsaved recovery text')
  await expect(page.getByRole('status')).toContainText('\u4fdd\u5b58\u306b\u5931\u6557')
}

test('failed save: cancel navigation or explicitly leave for settings without clearing draft', async ({ page }) => {
  await failNoteWrites(page)
  const settings = page.getByRole('button', { name: '\u8a2d\u5b9a', exact: true })
  page.once('dialog', dialog => dialog.dismiss())
  await settings.click()
  await expect(page.locator('textarea')).toHaveValue('unsaved recovery text')
  await expect(settings).toBeEnabled()
  page.once('dialog', dialog => dialog.accept())
  await settings.click()
  await page.waitForURL('**/settings')
  const draftStillPresent = await page.evaluate(() => Object.keys(localStorage).some(key =>
    key.startsWith('note-draft:') && localStorage.getItem(key)?.includes('unsaved recovery text')))
  expect(draftStillPresent).toBe(true)
})

test('failed save: user can explicitly sign out while preserving recoverable draft', async ({ page }) => {
  await failNoteWrites(page)
  const signOut = page.getByRole('button', { name: '\u30b5\u30a4\u30f3\u30a2\u30a6\u30c8', exact: true })
  page.once('dialog', dialog => dialog.accept())
  await signOut.click()
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible()
  const draftStillPresent = await page.evaluate(() => Object.keys(localStorage).some(key =>
    key.startsWith('note-draft:') && localStorage.getItem(key)?.includes('unsaved recovery text')))
  expect(draftStillPresent).toBe(true)
})
