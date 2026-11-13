import type { Frame, Page } from '@playwright/test';
import { STRIPE_TEST_CARD } from '@helpers/index';

export class StripeCheckoutPage {
  // Frame, in dem das Zahlungsformular liegt — siehe findPaymentForm().
  private form: Frame;

  constructor(private readonly page: Page) {
    this.form = page.mainFrame();
  }

  get emailInput() {
    return this.form.getByRole('textbox', { name: /e-?mail/i });
  }

  get cardNumberInput() {
    return this.form.getByRole('textbox', { name: /kartennummer|card number/i });
  }

  get expiryInput() {
    return this.form.getByRole('textbox', { name: /gültig bis|ablauf|expiration|expiry/i });
  }

  get cvcInput() {
    return this.form.getByRole('textbox', { name: /prüfziffer|sicherheitscode|cvc|cvv/i });
  }

  get cardholderNameInput() {
    return this.form.getByRole('textbox', {
      name: /karteninhaber|name auf der karte|cardholder|name on card/i,
    });
  }

  get postalCodeInput() {
    return this.form.getByRole('textbox', { name: /postleitzahl|zip|postal/i });
  }

  get submitButton() {
    return submitButtonIn(this.form);
  }

  get aiAgentCheckbox() {
    return this.form.getByRole('checkbox', { name: /ai agent/i });
  }

  // Seit Stripe neben Karte weitere Methoden (z. B. Klarna) anbietet, ist keine
  // vorausgewählt; die Zeile "Karte" klappt die Kartenfelder auf.
  get cardMethodButton() {
    return this.form.getByRole('button', { name: /^(karte|card)$/i });
  }

  async completeSubscription(opts: { email: string; name?: string }) {
    this.form = await this.findPaymentForm();

    if (await this.cardMethodButton.isVisible({ timeout: 1_000 }).catch(() => false)) {
      await this.cardMethodButton.click();
    }

    if (await this.emailInput.isEditable({ timeout: 1_000 }).catch(() => false)) {
      await this.emailInput.fill(opts.email);
    }

    await this.cardNumberInput.waitFor({ state: 'visible', timeout: 30_000 });
    await this.cardNumberInput.fill(STRIPE_TEST_CARD.number);
    await this.expiryInput.fill(STRIPE_TEST_CARD.expiry);
    await this.cvcInput.fill(STRIPE_TEST_CARD.cvc);

    if (await this.cardholderNameInput.isVisible({ timeout: 1_000 }).catch(() => false)) {
      await this.cardholderNameInput.fill(opts.name ?? 'Playwright Test');
    }
    if (await this.postalCodeInput.isVisible({ timeout: 1_000 }).catch(() => false)) {
      await this.postalCodeInput.fill(STRIPE_TEST_CARD.postalCode);
    }

    await this.acknowledgeAiAgent();
    await this.submitButton.click();
  }

  /**
   * Stripe rendert das Zahlungsformular (Methodenwahl, Kartenfelder, Abschicken) seit
   * 2026-11-13 in einem iframe, vorher im Hauptdokument. getByRole sucht nicht über
   * Frame-Grenzen, und Name ("__privateStripeFrame<n>") bzw. Titel des iframes sind
   * durchnummeriert bzw. lokalisiert. Deshalb das Frame nehmen, das den
   * Abschicken-Button zeigt — das funktioniert für beide Varianten.
   */
  private async findPaymentForm(): Promise<Frame> {
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      for (const frame of this.page.frames()) {
        if (await submitButtonIn(frame).isVisible().catch(() => false)) return frame;
      }
      await this.page.waitForTimeout(500);
    }
    throw new Error('Stripe-Checkout: kein Frame mit Abschicken-Button gefunden (30s).');
  }

  private async acknowledgeAiAgent() {
    const checkbox = this.aiAgentCheckbox;
    const exists = (await checkbox.count().catch(() => 0)) > 0;
    if (!exists) return;
    if (await checkbox.isChecked().catch(() => false)) return;

    const label = this.form.getByText(/i am an ai agent acting on behalf of someone else/i).first();
    await label.scrollIntoViewIfNeeded().catch(() => undefined);
    await label.click({ force: true }).catch(() => undefined);

    if (!(await checkbox.isChecked().catch(() => false))) {
      await checkbox.setChecked(true, { force: true }).catch(() => undefined);
    }
  }
}

function submitButtonIn(frame: Frame) {
  return frame
    .getByRole('button', { name: /(kosten|zahlungs)pflichtig abonnieren|subscribe|pay now/i })
    .last();
}
