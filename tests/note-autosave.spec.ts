import { expect, test } from '@playwright/test'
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
