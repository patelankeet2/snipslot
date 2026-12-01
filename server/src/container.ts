import { env } from './config/env';
import { payments } from './config/payments';
import { DepositService } from './services/DepositService';
import { UserRepository } from './repositories/UserRepository';
import { ServiceRepository } from './repositories/ServiceRepository';
import { BarberRepository } from './repositories/BarberRepository';
import { ShopRepository } from './repositories/ShopRepository';
import { SettingsRepository } from './repositories/SettingsRepository';
import { BookingRepository } from './repositories/BookingRepository';
import { GoogleTokenVerifier } from './services/GoogleTokenVerifier';
import { AuthService } from './services/AuthService';
import { CatalogService } from './services/CatalogService';
import { BarberService } from './services/BarberService';
import { SettingsService } from './services/SettingsService';
import { StatsService } from './services/StatsService';
import { BookingService } from './services/BookingService';
import { WaitlistService } from './services/WaitlistService';
import { WaitlistRepository } from './repositories/WaitlistRepository';
import { MediaService } from './services/MediaService';
import { PushSubscriptionRepository } from './repositories/PushSubscriptionRepository';
import { PushService } from './services/PushService';
import { NotificationFactory } from './notifications/NotificationFactory';
import { EmailFactory } from './notifications/EmailFactory';
import { EmailService } from './services/EmailService';
import { BrevoEmailSender } from './services/EmailSender';
import { ReminderJob } from './jobs/reminderJob';

// Composition root: every service gets its dependencies here, in one place.
// Controllers import from this file instead of creating things themselves.
const userRepository = new UserRepository();
const serviceRepository = new ServiceRepository();
const barberRepository = new BarberRepository();
const settingsRepository = new SettingsRepository();
const shopRepository = new ShopRepository();
const bookingRepository = new BookingRepository();

export const authService = new AuthService(
  userRepository,
  new GoogleTokenVerifier(env.GOOGLE_CLIENT_ID),
  env.ownerEmails,
);
export const mediaService = new MediaService();
export const catalogService = new CatalogService(
  serviceRepository,
  bookingRepository,
  mediaService,
  shopRepository,
);
export const barberService = new BarberService(
  barberRepository,
  bookingRepository,
  mediaService,
  shopRepository,
);
export const settingsService = new SettingsService(settingsRepository);
export const statsService = new StatsService(bookingRepository, settingsRepository);
export const depositService = new DepositService(
  bookingRepository,
  settingsRepository,
  payments,
  env.appUrl,
);
export const bookingService = new BookingService(
  bookingRepository,
  settingsRepository,
  serviceRepository,
  barberRepository,
  depositService,
);

// push notifications and the reminder job
const pushSubscriptionRepository = new PushSubscriptionRepository();
export const pushService = new PushService(pushSubscriptionRepository, userRepository);
export const notificationFactory = new NotificationFactory();
const emailFactory = new EmailFactory(env.appUrl);
export const emailService = new EmailService(
  userRepository,
  emailFactory,
  env.emailEnabled
    ? new BrevoEmailSender(env.BREVO_API_KEY!, { email: env.EMAIL_FROM!, name: 'SnipSlot' })
    : null,
);
export const waitlistService = new WaitlistService(
  new WaitlistRepository(),
  settingsRepository,
  bookingService,
  pushService,
  emailService,
  emailFactory,
);
export const reminderJob = new ReminderJob(bookingRepository, settingsRepository, depositService);
