// @ts-check
import { test, expect } from '@playwright/test';

test('has title', async ({ page }) => {
  await page.goto('http://localhost:3000/');

  // Expect a title "to contain" a substring.
  await expect(page).toHaveTitle(/Expensy/);
});

test('user can sign up from the home page', async ({ page }) => {
await page.goto('http://localhost:3000/');

  //Open the modal
  await page.getByRole('button', {
    name: "Sign Up",
    exact: true,
  }).click();

  const modal = page.getByRole('dialog');
  await expect(modal).toBeVisible();

  await modal.getByLabel('Email').fill('ivema@mail.com');
  await modal.getByLabel('Password').fill("Sada$111");
  await modal.getByLabel('Confirm Password').fill("Sada$111");
    await modal.getByRole('button', {
    name: 'Sign Up',
    exact: true,
  }).click();

  // Check that the user is now logged in.
await expect(
  page.getByRole('button', { name: 'Log out' })
).toBeVisible();

// Optionally, check that the modal closed.
await expect(modal).not.toBeVisible();
})
