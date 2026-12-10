/* ==========================================================================
   CRDC — Public configuration
   --------------------------------------------------------------------------
   Only PUBLIC values belong here. They are visible to every visitor.
   * SUPABASE_ANON_KEY is designed to be public: all data access is
     enforced by Row Level Security policies in supabase/schema.sql.
   * RAZORPAY_KEY_ID is the public key id. The key SECRET must only ever be
     set as a Supabase Edge Function secret (see docs/PAYMENTS.md).
   Leave the values empty to run the site in "preview" mode: public pages
   show the starter content, and every account, booking and payment
   feature explains that the backend is not yet configured.
   ========================================================================== */

export const CONFIG = {
  SUPABASE_URL: '',            // e.g. 'https://abcdefgh.supabase.co'
  SUPABASE_ANON_KEY: '',       // Project Settings → API → anon public key
  RAZORPAY_KEY_ID: '',         // e.g. 'rzp_live_xxxxxxxx' (public key id only)

  SITE_NAME: 'CRDC',
  STUDIO_TIMEZONE: 'Asia/Kolkata',
  CURRENCY: 'INR',
  LOCALE: 'en-IN',

  // Storage buckets created by supabase/schema.sql
  MEDIA_BUCKET: 'media',       // public images, video, documents published on the site
  UPLOADS_BUCKET: 'uploads',   // private customer uploads (references, documents)
  MAX_UPLOAD_MB: 20,
};

export const isConfigured = () => Boolean(CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY);
export const paymentsConfigured = () => isConfigured() && Boolean(CONFIG.RAZORPAY_KEY_ID);
