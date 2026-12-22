import { expect, test, type Page } from '@playwright/test'

/** Crée une séance aujourd'hui depuis le planning (l'app s'ouvre dessus). */
async function createTodaySession(page: Page, title: string) {
  await page.goto('/')
  const today = await page.evaluate(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  })
  const add = page.getByRole('button', { name: `Ajouter une séance le ${today}` })
  await add.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await add.click()
  await expect(page.getByLabel('Nom')).toBeVisible()
  await page.getByLabel('Nom').fill(title)
  await page.getByLabel('Nom').blur()
}

async function addExercise(page: Page, search: string, name: RegExp) {
  await page.getByRole('button', { name: 'Ajouter un exercice' }).click()
  await page.getByPlaceholder(/Rechercher/).fill(search)
  await page.getByRole('dialog').getByRole('button', { name }).click()
}

test('séance complète : créer, faire, saisir les charges, voir la progression', async ({ page }) => {
  await createTodaySession(page, 'Jambes A')
  await addExercise(page, 'squat barre', /Squat barre/)
  // 2 séries de 5 à 80 kg, repos 1 s : tout se règle dans le tableau des séries
  await page.getByRole('button', { name: 'Supprimer la série 3' }).click()
  await expect(page.getByRole('button', { name: 'Supprimer la série 3' })).toBeHidden()
  for (const i of [1, 2]) {
    await page.getByLabel(`Reps série ${i}`, { exact: true }).fill('5')
    await page.getByLabel(`Reps série ${i}`, { exact: true }).blur()
  }
  await page.getByLabel('Charge série 1 (kg)', { exact: true }).fill('80')
  await page.getByLabel('Charge série 1 (kg)', { exact: true }).blur()
  // La charge se reporte sur la série suivante
  await expect(page.getByLabel('Charge série 2 (kg)', { exact: true })).toHaveValue('80')
  await page.getByLabel('Repos secondes', { exact: true }).fill('01')
  await page.getByLabel('Repos secondes', { exact: true }).blur()
  await page.getByLabel('Repos minutes', { exact: true }).fill('0')
  await page.getByLabel('Repos minutes', { exact: true }).blur()
  await expect(page.getByText('2 × 5, 80 kg, repos 1s')).toBeVisible()
  // Les + / − marchent aussi
  await page.getByRole('button', { name: 'Reps série 2 plus' }).click()
  await expect(page.getByLabel('Reps série 2', { exact: true })).toHaveValue('6')
  await page.getByRole('button', { name: 'Reps série 2 moins' }).click()
  await expect(page.getByLabel('Reps série 2', { exact: true })).toHaveValue('5')

  await page.getByRole('button', { name: /Démarrer la séance/ }).click()
  await expect(page.getByRole('heading', { name: 'Squat barre' })).toBeVisible()
  await expect(page.getByLabel('Charge série 1 (kg)', { exact: true })).toHaveValue('80')
  await page.getByLabel('Charge série 1 (kg)', { exact: true }).fill('82,5')
  await page.getByRole('button', { name: 'Valider la série 1' }).click()
  // Le minuteur de repos s'affiche puis se termine (repos de 1 s)
  await expect(page.getByRole('timer')).toBeVisible()
  await expect(page.getByRole('timer')).toBeHidden({ timeout: 5000 })
  // La série 2 reprend la charge de la série 1
  await expect(page.getByLabel('Charge série 2 (kg)', { exact: true })).toHaveValue('82,5')
  await page.getByRole('button', { name: 'Valider la série 2' }).click()
  await page.getByRole('button', { name: 'Valider la séance' }).last().click()

  await expect(page.getByText('Faite')).toBeVisible()
  await expect(page.getByText('825', { exact: true })).toBeVisible()
  await expect(page.getByText('kg soulevés')).toBeVisible()

  await page.getByRole('link', { name: 'Suivi' }).click()
  await expect(page.getByRole('heading', { name: 'Séances par semaine' })).toBeVisible()
  await page.getByRole('button', { name: 'Records', exact: true }).click()
  await expect(page.getByText(/Record 82,5 kg/)).toBeVisible()
  await page.getByRole('link', { name: /Squat barre/ }).click()
  await expect(page.getByText('1RM estimé')).toBeVisible()
})

test('planning : déplacer une séance par glisser-déposer', async ({ page }) => {
  await createTodaySession(page, 'Haut du corps')
  await page.getByRole('link', { name: 'Planning' }).click()
  const card = page.locator('[data-session]', { hasText: 'Haut du corps' })
  await expect(card).toBeVisible()
  const days = await page.locator('[data-day]').evaluateAll((els) => els.map((e) => e.getAttribute('data-day')))
  const today = await card.evaluate((el) => el.closest('[data-day]')!.getAttribute('data-day'))
  // Le jour voisin (visible à l'écran quel que soit le jour de la semaine)
  const week = days.filter((d) => d !== 'non-planifiees')
  const i = week.indexOf(today)
  const target = week[i > 0 ? i - 1 : i + 1]!
  const targetBox = page.locator(`[data-day="${target}"]`)
  // Au centre de l'écran : sinon la barre d'onglets flottante peut recouvrir la séance
  await card.evaluate((el) => el.scrollIntoView({ block: 'center' }))

  const from = (await card.boundingBox())!
  const to = (await targetBox.boundingBox())!
  await page.mouse.move(from.x + 20, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + 20, from.y + from.height / 2 + 10, { steps: 3 })
  await page.mouse.move(to.x + 40, to.y + to.height / 2, { steps: 12 })
  await page.mouse.up()

  await expect(targetBox.locator('[data-session]', { hasText: 'Haut du corps' })).toBeVisible()
  // Persisté : toujours au bon jour après rechargement
  await page.reload()
  await expect(page.locator(`[data-day="${target}"] [data-session]`, { hasText: 'Haut du corps' })).toBeVisible()
})

test('bibliothèque : exercices regroupés par machine / poste', async ({ page }) => {
  await page.goto('/exercices')
  await page.getByRole('button', { name: 'Par machine / poste' }).click()
  await expect(page.getByText(/318 exercices, \d+ postes/)).toBeVisible()
  const smith = page.locator('details', { has: page.getByText('Smith machine', { exact: true }) })
  await smith.locator('summary').click()
  await expect(smith.getByText('Squat guidé (Smith)')).toBeVisible()

  // Fiche d'un exercice : les autres exercices du même poste
  await smith.getByText('Squat guidé (Smith)').click()
  await expect(page.getByRole('heading', { name: 'Sur le même poste' })).toBeVisible()
  await expect(page.getByText('Développé couché à la Smith')).toBeVisible()
  await page.getByRole('link', { name: /Voir les \d+ exercices de ce poste/ }).click()
  await expect(page.locator('details[open]', { has: page.getByText('Smith machine', { exact: true }) })).toBeVisible()
})

test('bibliothèque : créer un exercice perso et l’utiliser dans une séance', async ({ page }) => {
  await page.goto('/exercices')
  await expect(page.getByText('318 exercices')).toBeVisible()
  // Filtre par matériel (machines des salles)
  await page.getByRole('button', { name: 'Machines', exact: true }).click()
  await expect(page.getByText('Pendulum squat (Gym80)')).toBeVisible()
  await expect(page.getByText('Squat barre', { exact: true })).toBeHidden()
  await page.getByRole('button', { name: 'Machines', exact: true }).click()
  await page.getByRole('link', { name: 'Nouvel exercice' }).click()
  await page.getByLabel('Nom').fill('Pompes diamant')
  await page.getByRole('button', { name: 'triceps' }).click()
  await page.getByLabel('Point clé').fill('Mains en losange')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByRole('heading', { name: 'Pompes diamant' })).toBeVisible()

  await createTodaySession(page, 'Bras')
  await addExercise(page, 'diamant', /Pompes diamant/)
  await expect(page.getByText('Pompes diamant')).toBeVisible()
})

test('hors-ligne : l’app et les clips marchent sans réseau', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Planning' })).toBeVisible()
  // Attend que le service worker ait mis l'app en cache
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready
    if (reg.active?.state !== 'activated') await new Promise((r) => reg.active!.addEventListener('statechange', r))
  })
  await page.reload()

  // Télécharge toutes les vidéos depuis le profil
  await page.goto('/profil')
  await page.getByRole('button', { name: /Tout télécharger/ }).click()
  await expect(page.getByText('318 / 318 clips sur ce téléphone.')).toBeVisible({ timeout: 120_000 })

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Profil' })).toBeVisible()
  await page.goto('/exercices/Pendulum_Squat')
  await expect(page.getByRole('heading', { name: 'Pendulum squat (Gym80)' })).toBeVisible()
  // Le clip est servi depuis le cache, sans réseau. (On vérifie le fichier et non la lecture :
  // le Chromium des tests ne lit pas le H.264, contrairement à Safari sur iPhone.)
  const clip = await page.evaluate(async () => {
    const r = await fetch('/media/exercises/Pendulum_Squat.mp4')
    return { ok: r.ok, size: (await r.blob()).size }
  })
  expect(clip.ok).toBe(true)
  expect(clip.size).toBeGreaterThan(50_000)

  // On peut créer et remplir une séance hors-ligne
  await createTodaySession(page, 'Séance sans réseau')
  await addExercise(page, 'gainage', /Gainage \(planche\)/)
  await expect(page.getByText('Gainage (planche)')).toBeVisible()
  await context.setOffline(false)
})

test('les clips des séances à venir se téléchargent tout seuls', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready
    if (reg.active?.state !== 'activated') await new Promise((r) => reg.active!.addEventListener('statechange', r))
  })
  await createTodaySession(page, 'Jambes machines')
  await addExercise(page, 'presse verticale', /Presse verticale/)
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const c = await caches.open('chocofit-clips-v1')
          return !!(await c.match('/media/exercises/Vertical_Leg_Press.mp4'))
        }),
      { timeout: 15_000 },
    )
    .toBe(true)
})

test('planning : déplacer une séance avec le bouton Déplacer', async ({ page }) => {
  await createTodaySession(page, 'Jambes B')
  await page.getByRole('link', { name: 'Planning' }).click()
  const card = page.locator('[data-session]', { hasText: 'Jambes B' })
  const today = await card.evaluate((el) => el.closest('[data-day]')!.getAttribute('data-day'))
  const days = await page.locator('[data-day]').evaluateAll((els) => els.map((e) => e.getAttribute('data-day')))
  const target = days.find((d) => d !== today && d !== 'non-planifiees')!
  await page.getByRole('button', { name: 'Actions pour Jambes B', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: /Déplacer/ }).click()
  await expect(page.getByText(/Touche le jour où mettre/)).toBeVisible()
  await page.locator(`[data-day="${target}"]`).click()
  await expect(page.locator(`[data-day="${target}"] [data-session]`, { hasText: 'Jambes B' })).toBeVisible()
  await expect(page.getByText(/Touche le jour où mettre/)).toBeHidden()
})

test('noter ses charges depuis la séance, puis les retrouver dans le suivi', async ({ page }) => {
  await createTodaySession(page, 'Haut du corps')
  await addExercise(page, 'développé couché barre', /Développé couché barre/)
  await page.getByLabel('Charge série 1 (kg)', { exact: true }).fill('60')
  await page.getByLabel('Reps série 1', { exact: true }).fill('8')
  await page.getByRole('button', { name: 'Valider la série 1' }).click()
  await expect(page.getByText('8 × 60')).toBeVisible()
  page.once('dialog', (d) => d.accept()) // 2 séries sur 3 pas notées : on valide quand même
  await page.getByRole('button', { name: 'Valider la séance' }).click()
  await expect(page.getByText('Faite', { exact: true })).toBeVisible()

  await page.getByRole('link', { name: 'Suivi' }).click()
  // Calendrier : la séance du jour est listée
  await page.getByRole('button', { name: 'Calendrier' }).click()
  await expect(page.getByRole('link', { name: /Haut du corps/ })).toBeVisible()
  // Historique : détail des charges et comptage par type
  await page.getByRole('button', { name: 'Historique' }).click()
  await expect(page.getByText('1 fois')).toBeVisible()
  await page.locator('details', { hasText: 'Haut du corps' }).locator('summary').click()
  await expect(page.getByText('60 kg × 8')).toBeVisible()
})

test('séance : réordonner les exercices et en jeter un à la poubelle', async ({ page }) => {
  await createTodaySession(page, 'Ordre')
  await addExercise(page, 'squat barre', /Squat barre/)
  await addExercise(page, 'presse à cuisses', /Presse à cuisses/)
  await addExercise(page, 'leg extension', /^Leg extension quadriceps/)
  const names = () => page.locator('[aria-label^="Déplacer ou retirer"]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')!.replace('Déplacer ou retirer ', '')))
  await expect.poll(names).toEqual(['Squat barre', 'Presse à cuisses', 'Leg extension'])

  async function drag(handle: string, to: { x: number; y: number }) {
    const h = page.getByRole('button', { name: `Déplacer ou retirer ${handle}` })
    const b = (await h.boundingBox())!
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await page.mouse.down()
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 8, { steps: 3 })
    await page.mouse.move(to.x, to.y, { steps: 15 })
    await page.mouse.up()
  }

  // Leg extension tout en haut
  // Referme la carte ouverte pour avoir toute la liste à l'écran
  await page.getByRole('button', { name: /^Leg extension quadriceps|^Leg extension 3/ }).first().click()
  const first = (await page.getByRole('button', { name: 'Déplacer ou retirer Squat barre' }).boundingBox())!
  await drag('Leg extension', { x: first.x + 10, y: first.y - 4 })
  await expect.poll(names).toEqual(['Leg extension', 'Squat barre', 'Presse à cuisses'])

  // Presse à cuisses à la poubelle, puis Annuler
  const h = page.getByRole('button', { name: 'Déplacer ou retirer Presse à cuisses' })
  await h.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const b = (await h.boundingBox())!
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 8, { steps: 3 })
  const trash = page.getByText('Glisser ici pour retirer')
  await expect(trash).toBeVisible()
  const t = (await trash.boundingBox())!
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2, { steps: 15 })
  await page.mouse.up()
  await expect.poll(names).toEqual(['Leg extension', 'Squat barre'])
  await page.getByRole('button', { name: 'Annuler' }).click()
  await expect.poll(names).toEqual(['Leg extension', 'Squat barre', 'Presse à cuisses'])
})

test('les charges prévues sont enregistrées sans valider, et suivent la copie de la séance', async ({ page }) => {
  await createTodaySession(page, 'Pecs prévue')
  await addExercise(page, 'développé couché barre', /Développé couché barre/)
  await page.getByLabel('Charge série 1 (kg)', { exact: true }).fill('70')
  await page.getByLabel('Charge série 1 (kg)', { exact: true }).blur()
  await expect(page.getByLabel('Charge série 3 (kg)', { exact: true })).toHaveValue('70')
  // Rechargement : la charge prévue est toujours là, sans avoir validé de série
  await page.reload()
  await page.getByRole('button', { name: /^Développé couché barre 3 × 10/ }).click()
  await expect(page.getByLabel('Charge série 1 (kg)', { exact: true })).toHaveValue('70')

  // Dupliquer depuis le planning : la copie garde les charges prévues
  await page.getByRole('link', { name: 'Planning' }).click()
  const card = page.locator('[data-session]', { hasText: 'Pecs prévue' })
  const today = await card.evaluate((el) => el.closest('[data-day]')!.getAttribute('data-day'))
  const days = await page.locator('[data-day]').evaluateAll((els) => els.map((e) => e.getAttribute('data-day')))
  const target = days.find((d) => d !== today && d !== 'non-planifiees')!
  await page.getByRole('button', { name: 'Actions pour Pecs prévue', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: /Dupliquer/ }).click()
  await page.locator(`[data-day="${target}"]`).click()
  const copy = page.locator(`[data-day="${target}"] [data-session]`, { hasText: 'Pecs prévue' })
  await expect(copy).toBeVisible()
  await copy.click()
  await expect(page.getByText('3 × 10, 70 kg')).toBeVisible()

  // Vue mois : toucher le jour ouvre ses séances (nom et nombre d'exercices)
  await page.goto(`/planning?d=${target}&vue=mois`)
  await page.locator(`[data-day="${target}"]`).click()
  await expect(page.getByRole('dialog').getByText('Pecs prévue')).toBeVisible()
  await expect(page.getByRole('dialog').getByText('1 exercice, 3 séries')).toBeVisible()
})

test('les boutons + / − ne s’emballent pas et restent sur des pas propres', async ({ page }) => {
  await createTodaySession(page, 'Test boutons')
  await addExercise(page, 'tirage horizontal poulie', /^Tirage horizontal poulie/)
  const kg = page.getByLabel('Charge série 1 (kg)', { exact: true })
  const plus = page.getByRole('button', { name: 'Charge série 1 (kg) plus', exact: true })
  const minus = page.getByRole('button', { name: 'Charge série 1 (kg) moins', exact: true })

  // Case vide : le premier + donne un pas (2,5 kg), pas 0
  await plus.click()
  await expect(kg).toHaveValue('2,5')

  // Appui long sur − jusqu'à 0 (le bouton se « désactive » pendant l'appui), puis on lâche
  const b = (await minus.boundingBox())!
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(900)
  await page.mouse.up()
  await expect(kg).toHaveValue('0')
  // Une saisie au clavier ensuite n'est plus modifiée toute seule
  await kg.fill('10,76')
  await page.waitForTimeout(1200)
  await expect(kg).toHaveValue('10,76')
  await kg.blur()
  // + / − recalent sur la grille de 2,5 kg
  await plus.click()
  await expect(kg).toHaveValue('12,5')
  await minus.click()
  await minus.click()
  await expect(kg).toHaveValue('7,5')

  // Appui long sur + : ça monte, et ça s'arrête quand on lâche
  const p = (await plus.boundingBox())!
  await page.mouse.move(p.x + p.width / 2, p.y + p.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(800)
  await page.mouse.up()
  const after = await kg.inputValue()
  expect(Number(after.replace(',', '.'))).toBeGreaterThan(10)
  await page.waitForTimeout(1000)
  await expect(kg).toHaveValue(after)
})

test('un + juste après une saisie n’est pas annulé par l’enregistrement (téléphone lent)', async ({ page }) => {
  await createTodaySession(page, 'Téléphone lent')
  await addExercise(page, 'tirage horizontal poulie', /^Tirage horizontal poulie/)
  const kg = page.getByLabel('Charge série 1 (kg)', { exact: true })
  const plus = page.getByRole('button', { name: 'Charge série 1 (kg) plus', exact: true })
  // Processeur ralenti : l'enregistrement de 10,76 revient pendant l'appui sur +
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 10 })
  await kg.fill('10,76')
  await kg.blur()
  await plus.click()
  await expect(kg).toHaveValue('12,5')
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
})

test('taper plusieurs séries à la suite : aucune saisie n’est perdue', async ({ page }) => {
  await createTodaySession(page, 'Saisie rapide')
  await addExercise(page, 'tirage horizontal poulie', /^Tirage horizontal poulie/)
  const kg = (i: number) => page.getByLabel(`Charge série ${i} (kg)`, { exact: true })
  // Téléphone lent : la base met du temps à renvoyer chaque modification
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 })
  // Série 1 validée, puis on tape les séries 2 et 3 sans attendre
  await kg(1).fill('25')
  await page.getByRole('button', { name: 'Valider la série 1' }).click()
  await kg(2).fill('2,5')
  await kg(3).click()
  await kg(3).fill('8')
  await page.getByLabel('Reps série 2', { exact: true }).click()
  await page.getByLabel('Reps série 2', { exact: true }).fill('12')
  await kg(1).click()
  await page.waitForTimeout(1500)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
  await page.reload()
  await page.getByRole('button', { name: /^Tirage horizontal poulie 3 ×/ }).click()
  await expect(kg(1)).toHaveValue('25')
  await expect(kg(2)).toHaveValue('2,5')
  await expect(kg(3)).toHaveValue('8')
  await expect(page.getByLabel('Reps série 2', { exact: true })).toHaveValue('12')
})
