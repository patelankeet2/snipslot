import { env } from './config/env';
import { payments } from './config/payments';
import { DepositService } from './services/DepositService';
import { UserRepository } from './repositories/UserRepository';
import { ServiceRepository } from './repositories/ServiceRepository';
import { BarberRepository } from './repositories/BarberRepository';
import { ShopService } from './services/ShopService';
import { ShopRepository } from './repositories/ShopRepository';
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
import { ReviewService } from './services/ReviewService';
import { TimeOffRepository } from './repositories/TimeOffRepository';
import { TimeOffService } from './services/TimeOffService';
import { CustomerNoteRepository } from './repositories/CustomerNoteRepository';
import { CustomerService } from './services/CustomerService';
import { AccountService } from './services/AccountService';
import { StaffService } from './services/StaffService';
import { LoyaltyService } from './services/LoyaltyService';

// Composition root: every service gets its dependencies here, in one place.
// Controllers import from this file instead of creating things themselves.
const userRepository = new UserRepository();
const serviceRepository = new ServiceRepository();
export const barberRepository = new BarberRepository();
export const shopRepository = new ShopRepository();
export const bookingRepository = new BookingRepository();

export const authService = new AuthService(
  userRepository,
  new GoogleTokenVerifier(env.GOOGLE_CLIENT_ID),
  env.ownerEmails,
  shopRepository,
  barberRepository,
);
export const mediaService = new MediaService();
export const catalogService = new CatalogService(
  serviceRepository,
  bookingRepository,
  mediaService,
);
export const barberService = new BarberService(barberRepository, bookingRepository, mediaService);
export const settingsService = new SettingsService(shopRepository);
export const statsService = new StatsService(bookingRepository);
export const depositService = new DepositService(bookingRepository, payments, env.appUrl);
export const reviewService = new ReviewService(bookingRepository);
const timeOffRepository = new TimeOffRepository();
export const loyaltyService = new LoyaltyService(bookingRepository);
export const bookingService = new BookingService(
  bookingRepository,
  serviceRepository,
  barberRepository,
  depositService,
  timeOffRepository,
  loyaltyService,
);

// push notifications and the reminder job
const pushSubscriptionRepository = new PushSubscriptionRepository();
export const pushService = new PushService(
  pushSubscriptionRepository,
  shopRepository,
  barberRepository,
);
export const notificationFactory = new NotificationFactory();
export const emailFactory = new EmailFactory(env.appUrl);
export const emailService = new EmailService(
  userRepository,
  emailFactory,
  env.emailEnabled
    ? new BrevoEmailSender(env.BREVO_API_KEY!, { email: env.EMAIL_FROM!, name: 'SnipSlot' })
    : null,
);
export const waitlistRepository = new WaitlistRepository();
export const waitlistService = new WaitlistService(
  waitlistRepository,
  shopRepository,
  bookingService,
  pushService,
  emailService,
  emailFactory,
);
export const timeOffService = new TimeOffService(
  timeOffRepository,
  barberRepository,
  bookingRepository,
  waitlistService,
);
const customerNoteRepository = new CustomerNoteRepository();
export const customerService = new CustomerService(bookingRepository, customerNoteRepository);
export const staffService = new StaffService(
  barberRepository,
  userRepository,
  emailService,
  emailFactory,
);
export const accountService = new AccountService(
  userRepository,
  bookingRepository,
  waitlistRepository,
  pushSubscriptionRepository,
  customerNoteRepository,
  shopRepository,
  bookingService,
  barberRepository,
);
export const shopService = new ShopService(
  shopRepository,
  userRepository,
  pushService,
  emailService,
  emailFactory,
  env.ownerEmails,
);
export const reminderJob = new ReminderJob(bookingRepository, shopRepository, depositService);
