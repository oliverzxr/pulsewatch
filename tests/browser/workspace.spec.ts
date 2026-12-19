import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { Check } from '../../src/shared/contracts.ts';

const base = 'http://127.0.0.1:3302/';
const email = 'notificacoes@example.test';
const password = 'pulsewatch-notificacoes-local';

async function login(page: Page) {
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

test('opera o histórico de alertas e salva configurações no celular com verificações sintéticas', async ({ page }) => {
  test.setTimeout(45000);
  await page.setViewportSize({ width: 390, height: 844 });
  const signup = await page.request.post(base + 'api/auth/sign-up/email', {
    headers: { Origin: new URL(base).origin }, data: { email, password, name: 'Operador local' },
  });
  expect(signup.status()).toBe(204);
  await page.goto(base);
  await login(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Visão geral' })).toBeVisible();
  await page.getByRole('button', { name: 'Adicionar monitor', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nome do monitor').fill('Serviço de teste');
  await dialog.getByLabel('URL', { exact: true }).fill('https://status.pulsewatch.test/browser');
  await dialog.getByRole('button', { name: 'Adicionar monitor' }).click();
  const monitor = page.getByRole('link', { name: 'Serviço de teste', exact: true });
  await expect(monitor).toBeVisible();
  const href = await monitor.getAttribute('href');
  const id = href?.split('/').at(-1);
  expect(id).toBeTruthy();

  async function checks() {
    const response = await page.request.get(base + 'api/monitors/' + id + '/checks');
    return (await response.json() as { checks: Check[] }).checks;
  }

  await expect.poll(async () => (await checks()).length).toBe(1);
  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  const alerts = nav.getByRole('link', { name: 'Alertas', exact: true });
  const settings = nav.getByRole('link', { name: 'Configurações', exact: true });
  await expect(nav.getByRole('link')).toHaveCount(5);
  await expect(alerts.locator('.nav-alert-count')).toHaveText('1', { timeout: 15000 });
  await alerts.press('Enter');
  await expect(alerts).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('Indisponibilidade', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Monitor', exact: true }).selectOption({ label: 'Serviço de teste' });
  const unread = page.getByRole('button', { name: 'Não lidos', exact: true });
  await unread.click();
  await page.getByRole('button', { name: 'Marcar como lido', exact: true }).click();
  await expect(page.getByText('Nenhum alerta com estes filtros')).toBeVisible();
  await expect(unread).toBeFocused();
  await expect(alerts.locator('.nav-alert-count')).toHaveCount(0);
  await page.getByRole('button', { name: 'Lidos', exact: true }).click();
  await page.getByRole('button', { name: 'Marcar como não lido', exact: true }).click();
  await expect(page.getByText('Nenhum alerta com estes filtros')).toBeVisible();
  await page.getByRole('button', { name: 'Todos', exact: true }).click();
  await expect(page.getByText('Não lido', { exact: true })).toBeVisible();

  async function verify(count: number) {
    await page.goto(base + href);
    await expect(page.getByRole('heading', { level: 1, name: 'Serviço de teste' })).toBeVisible();
    await page.getByRole('button', { name: 'Verificar agora' }).click();
    await expect.poll(async () => (await checks()).length).toBe(count);
  }

  await verify(2);
  await expect.poll(async () => (await checks())[0]?.status).toBe('down');
  await alerts.click();
  await expect(page.locator('.alert-row')).toHaveCount(1);
  await verify(3);
  await alerts.click();
  await expect(page.locator('.alert-row')).toHaveCount(2);
  await expect(page.getByText('Recuperação', { exact: true })).toBeVisible();

  await settings.press('Enter');
  await expect(settings).toHaveAttribute('aria-current', 'page');
  await page.getByLabel('Nome de exibição').fill('Operador atualizado');
  await page.getByLabel('Período ao abrir o painel').selectOption('7d');
  await page.getByRole('button', { name: 'Salvar conta', exact: true }).click();
  await expect(page.getByText('Preferências da conta salvas.')).toBeVisible();
  const preferences = page.getByRole('form', { name: 'Serviço de teste' });
  await preferences.getByRole('checkbox', { name: 'Recuperação' }).uncheck();
  await preferences.getByRole('button', { name: 'Salvar alertas de Serviço de teste' }).click();
  await expect(page.getByText('Preferências salvas para Serviço de teste.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Nome de exibição')).toHaveValue('Operador atualizado');
  await expect(page.getByLabel('Período ao abrir o painel')).toHaveValue('7d');
  await expect(preferences.getByRole('checkbox', { name: 'Recuperação' })).not.toBeChecked();
  await expect(preferences.getByRole('checkbox', { name: 'Indisponibilidade' })).toBeChecked();

  await verify(4);
  await verify(5);
  await alerts.click();
  await expect(page.locator('.alert-row')).toHaveCount(3);
  await expect(page.getByText('Recuperação', { exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Sair da conta' }).click();
  await login(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Alertas' })).toBeVisible();
  await expect(page.locator('.alert-row')).toHaveCount(3);
  await nav.getByRole('link', { name: 'Visão geral', exact: true }).click();
  await expect(page.getByRole('button', { name: '7 dias' })).toHaveAttribute('aria-pressed', 'true');
  await alerts.click();
  await expect(page.locator('.alert-row')).toHaveCount(3);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.locator('.alert-row').last()).toBeInViewport();
  await expect(alerts.locator('.nav-alert-count')).toHaveText('3');
  await page.setViewportSize({ width: 320, height: 720 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
