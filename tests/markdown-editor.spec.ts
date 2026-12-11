import { expect, test } from '@playwright/test'
import { appPath } from './helpers/paths'
import { seedUserSettings } from './helpers/seedUserSettings'

test('選択範囲に書式を適用し、キーボードで取り消せる', async ({ page }) => {
  await seedUserSettings(page)
  await page.goto(appPath('/notes/new'))
  const body = page.getByRole('textbox', { name: 'ノートの本文' })
  await body.fill('日本語のノート')
  await body.press('Control+a')
  await body.press('Control+b')
  await expect(body).toHaveValue('**日本語のノート**')
  await body.press('Control+z')
  await expect(body).toHaveValue('日本語のノート')
  await body.fill('一行目\n二行目')
  await body.press('Control+a')
  await page.getByRole('button', { name: '箇条書き' }).click()
  await expect(body).toHaveValue('- 一行目\n- 二行目')
})
