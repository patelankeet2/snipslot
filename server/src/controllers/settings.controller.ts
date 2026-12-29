import type { Request, Response } from 'express';
import { depositService, emailService, settingsService } from '../container';

export async function getSettings(req: Request, res: Response) {
  const settings = settingsService.view(req.shop!);
  // the profile page hides the email setting when emails are not set up
  res.json({
    settings,
    emailEnabled: emailService.enabled,
    paymentsEnabled: depositService.enabled && req.shop!.depositsAllowed,
  });
}

export async function updateDeposit(req: Request, res: Response) {
  const settings = await settingsService.view(
    await settingsService.updateDeposit(req.shop!, req.body.depositAmount),
  );
  res.json({ settings });
}

export async function updateLoyalty(req: Request, res: Response) {
  const settings = settingsService.view(
    await settingsService.updateLoyalty(req.shop!, req.body.every),
  );
  res.json({ settings });
}

export async function updateTimezone(req: Request, res: Response) {
  const settings = settingsService.view(
    await settingsService.updateTimezone(req.shop!, req.body.timezone),
  );
  res.json({ settings });
}

export async function updateHours(req: Request, res: Response) {
  const settings = settingsService.view(await settingsService.updateHours(req.shop!, req.body));
  res.json({ settings });
}
