import { expect, test } from '@playwright/test';

test('driver registers, books, pays, and attendant checks in & out', async ({ page }) => {
  const uniqueEmail = `e2e_${Date.now()}@smartpark.in`;

  // 1. Register Driver
  await page.goto('/register');
  await page.getByLabel('Full name').fill('E2E Driver');
  await page.getByLabel('Email address').fill(uniqueEmail);
  await page.getByLabel('Password').fill('Password@123');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page).toHaveURL(/\/driver\/search/);

  // 2. Add Vehicle
  await page.getByRole('link', { name: 'My Vehicles' }).click();
  await page.getByLabel('Plate Number').fill('KA99EE1234');
  await page.getByRole('button', { name: 'Add Vehicle' }).click();
  await expect(page.getByText('KA99EE1234')).toBeVisible();

  // 3. Find Parking & Book Free 4W Slot
  await page.getByRole('link', { name: 'Find Parking' }).click();
  await page.getByRole('link', { name: 'View Live Slots' }).first().click();
  await page.getByRole('button', { name: /FOUR WHEELER/i }).first().click();
  await page.getByRole('button', { name: /Book & Pay/i }).click();

  await expect(page).toHaveURL(/\/driver\/bookings/);
  await expect(page.getByText('RESERVED')).toBeVisible();

  // 4. Copy QR token
  await page.getByRole('button', { name: 'Show QR Pass' }).first().click();
  await page.getByRole('button', { name: 'Copy QR token' }).click();
  const qrToken = await page.evaluate(() => navigator.clipboard.readText());
  await page.getByRole('button', { name: 'Close' }).click();

  // 5. Logout & Login as Attendant
  await page.getByRole('button', { name: 'Logout' }).click();
  await page.getByRole('button', { name: 'Attendant' }).click();
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/attendant\/gate/);

  // 6. Entry Scan & Exit Scan
  await page.getByLabel('Or paste QR token manually').fill(qrToken);
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByText(/Checked IN successfully/i)).toBeVisible();

  await page.getByRole('button', { name: 'Exit Check-Out' }).click();
  await page.getByLabel('Or paste QR token manually').fill(qrToken);
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByText(/Checked OUT successfully/i)).toBeVisible();
});
