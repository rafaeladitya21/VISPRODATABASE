-- Pengecek jam untuk fitur Pengingat (production). Dijalankan SEKALI di Supabase › SQL Editor, setelah web di-push.
-- Tiap menit database mengecek sendiri; web hanya dipanggil bila ada pengingat yang sudah jamnya.
--
-- Sebelum menekan Run: ganti ISI_CRON_SECRET dengan nilai CRON_SECRET yang sama persis di Vercel
-- (Settings › Environment Variables). Jangan simpan nilai aslinya di file ini.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('ISI_CRON_SECRET', 'mh_cron_secret');

select cron.schedule('mh-pengingat', '* * * * *', $$
  select net.http_get(
           url     := 'https://app.visualproduction.id/api/cron?hanya=pengingat',
           headers := jsonb_build_object('Authorization',
                        'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'mh_cron_secret')),
           timeout_milliseconds := 20000)
   where exists (select 1 from public.pengingat
                  where dikirim_at is null and waktu <= (now() at time zone 'Asia/Jakarta'));
$$);

-- Cek hasil panggilan : select status_code, content from net._http_response order by created desc limit 5;
-- Mematikan           : select cron.unschedule('mh-pengingat');
