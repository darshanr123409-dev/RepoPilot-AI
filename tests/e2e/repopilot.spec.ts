import { test, expect } from '@playwright/test';

test.describe('RepoPilot AI End-to-End Verification', () => {
  test('landing URL validation, registration, dashboard rejection of invalid repo, profile CRUD, theme toggle, and 404', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: /Understand Any Codebase\./i })).toBeVisible();

    // Verify invalid non-GitHub URL is rejected on Landing page
    const landingInput = page.getByLabel('GitHub repository URL');
    await landingInput.fill('https://evil.example.com/foo/bar');
    await page.getByRole('button', { name: /Analyze Repository/i }).click();
    await expect(page.getByText(/Only github\.com repositories are supported/i)).toBeVisible();

    // Navigate to registration and create an ephemeral user
    const uniqueSuffix = Date.now();
    await page.getByRole('link', { name: 'Get Started' }).click();
    await expect(page).toHaveURL(/\/register/);
    await page.getByPlaceholder('Ada Lovelace').fill('Playwright Tester');
    await page.getByPlaceholder('adalovelace').fill(`pwuser_${uniqueSuffix}`);
    await page.getByPlaceholder('ada@example.com').fill(`pw_${uniqueSuffix}@repopilot.dev`);
    await page.getByPlaceholder('••••••••').fill('StrongPass123!');
    await page.getByRole('button', { name: /Create Account/i }).click();

    await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
    await expect(page.getByText(/Welcome back, Playwright Tester/i)).toBeVisible();

    // Reject invalid GitHub URL on Dashboard without adding a repository
    const dashInput = page.getByPlaceholder(/https:\/\/github\.com\/owner\/repository/i);
    await dashInput.fill('https://example.org/invalid/repo');
    await page.getByRole('button', { name: /Analyze Repository/i }).click();
    await expect(page.getByText(/Only github\.com repositories are supported/i)).toBeVisible();

    // Navigate to Profile, modify details & add skill
    await page.getByRole('link', { name: 'Profile' }).click();
    await expect(page).toHaveURL(/\/profile/);
    await page.getByRole('button', { name: /Edit Profile/i }).click();
    await page.getByPlaceholder(/Full-Stack Software Engineer/i).fill('Principal Architect');
    await page.getByRole('button', { name: /Save Profile/i }).click();
    await expect(page.getByText(/Profile updated successfully/i)).toBeVisible();

    // Toggle theme in Settings between Light and Dark
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings/);
    await page.getByRole('button', { name: /Light Mode/i }).click();
    await expect(page.locator('html')).toHaveClass(/light/);
    await page.getByRole('button', { name: /Dark Mode/i }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);

    // Verify Private GitHub Token card is visible
    await expect(page.getByRole('heading', { name: /Private GitHub Repository Access/i })).toBeVisible();

    // Delete ephemeral test account via Profile modal so no test residue stays in DB
    await page.getByRole('link', { name: 'Profile' }).click();
    await page.getByRole('button', { name: /Delete Account/i }).click();
    await page.getByPlaceholder(/Confirm current password/i).fill('StrongPass123!');
    await page.getByRole('button', { name: /Confirm Delete/i }).click();
    await expect(page).toHaveURL(/\/login/);

    // Verify 404 route
    await page.goto('/does-not-exist-404');
    await expect(page.getByText('404')).toBeVisible();
  });
});
