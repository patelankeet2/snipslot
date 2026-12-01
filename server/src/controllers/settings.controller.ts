import type { Request, Response } from 'express';
import { depositService, emailService, settingsService } from '../container';

export async function getSettings(_req: Request, res: Response) {
  const settings = await settingsService.get();
  // the profile page hides the email setting when emails are not set up
  res.json({
    settings,
    emailEnabled: emailService.enabled,
    paymentsEnabled: depositService.enabled,
  });
}

export async function updateDeposit(req: Request, res: Response) {
  const settings = await settingsService.updateDeposit(req.body.depositAmount);
  res.json({ settings });
}

export async function updateHours(req: Request, res: Response) {
  const settings = await settingsService.updateHours(req.body);
  res.json({ settings });
}
