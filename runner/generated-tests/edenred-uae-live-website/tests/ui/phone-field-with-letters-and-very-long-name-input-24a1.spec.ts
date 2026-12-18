import { test, expect } from '../../fixtures';
import { ContactPage } from '../../pages/contact.page';
import data from '../../data/phone-field-with-letters-and-very-long-name-input-24a1.json';

test('Phone field with letters and very long Name input', async ({ page }) => {
  const contact = new ContactPage(page);
  const longName = data.namePart.repeat(data.nameRepeat);
  await contact.open();
  await contact.acceptCookies();
  await expect(contact.phone()).toBeVisible();

  await contact.phone().fill(data.phone);
  await contact.phone().press('Tab');
  const phoneValue = await contact.phone().inputValue();
  const phoneInvalid = await contact.phone().evaluate((el: HTMLInputElement) => !el.checkValidity());
  const lettersRejected = !/[a-zA-Z]/.test(phoneValue);
  expect(lettersRejected || phoneInvalid).toBe(true);

  await contact.name().fill(longName);
  const nameValue = await contact.name().inputValue();
  expect(nameValue.length).toBeGreaterThan(0);
  expect(nameValue.length).toBeLessThanOrEqual(longName.length);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await expect(contact.submit()).toBeVisible();
  await expect(page).toHaveURL(/\/contact-us\/$/);
});
