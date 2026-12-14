-- =====================================================================
-- schema_full.sql  (Temulang)  -  versi lengkap
-- Gabungan schema1 + schema2 + schema3. Jalankan SEKALI utuh di
-- Supabase > SQL Editor > New query > Run.
--
-- * AMAN dijalankan berulang. Akun, mahasiswa, laporan, dan foto tidak dihapus.
-- * Tabel notifikasi dan klaim yang masih berstruktur LAMA (punya kolom yang tidak
--   dikenal, mis. 'aksi') dibuat ulang SEKALI. Notifikasi dan riwayat pengajuan
--   di tabel lama itu hilang. Setelah strukturnya benar, tabel itu tidak disentuh lagi.
-- * Trigger sisa versi lama pada tabel penemu dan pencari dibuang, lalu dipasang
--   ulang yang benar.
-- * BAGIAN 5 (paling bawah): fitur CHAT. Chat hanya aktif setelah pelapor menekan
--   Terima di notifikasi. Saat pelapor menekan Konfirmasi di Profil (atau laporan
--   kadaluarsa), riwayat chat otomatis dihapus.
-- * Bisa dipakai di database baru maupun yang sudah memakai schema1.
-- * Sudah memuat perbaikan error "null value in column 'aksi' of relation
--   'notifikasi' violates not-null constraint": kolom sisa dari tabel lama
--   yang tidak dipakai (NOT NULL tanpa nilai bawaan) otomatis dilonggarkan,
--   lihat blok "1c" di BAGIAN 1.
--
-- Isi:
--   BAGIAN 1 : akun mahasiswa, laporan (pencari/penemu/foto), storage, notifikasi
--   BAGIAN 2 : laporan per akun, kuota 2/hari, view beranda & detail
--   BAGIAN 3 : pengajuan konfirmasi (terima/tolak), konfirmasi laporan
--   BAGIAN 4 : isi ulang tabel mahasiswa, izin tabel, reload cache API
-- =====================================================================

-- =====================================================================
-- BAGIAN 1 : (dari schema1)
-- =====================================================================

drop trigger  if exists setelah_daftar on auth.users;
drop function if exists public.buat_mahasiswa();
drop function if exists public.email_dari_nim(text);
drop view     if exists public.profil_pelapor cascade;

create table if not exists public.mahasiswa (
  mahasiswa_id uuid primary key references auth.users(id) on delete cascade,
  nama         varchar(100) not null,
  nim          varchar(100) not null unique,
  email        varchar(100) not null unique,
  password_hash varchar(255) not null,
  fakultas     varchar(100),
  prodi        varchar(100),
  angkatan     varchar(10),
  notif        varchar(50) not null default 'Email',
  created_at   timestamptz not null default now()
);

alter table public.mahasiswa enable row level security;

revoke all on public.mahasiswa from anon, authenticated;
grant select (mahasiswa_id, nama, nim, email, fakultas, prodi, angkatan, notif, created_at)
on public.mahasiswa to authenticated;
grant update (nama, fakultas, prodi, angkatan, notif)
on public.mahasiswa to authenticated;

drop policy if exists "mahasiswa lihat data sendiri" on public.mahasiswa;
create policy "mahasiswa lihat data sendiri"
on public.mahasiswa for select to authenticated
using (auth.uid() = mahasiswa_id);

drop policy if exists "mahasiswa ubah data sendiri" on public.mahasiswa;
create policy "mahasiswa ubah data sendiri"
on public.mahasiswa for update to authenticated
using (auth.uid() = mahasiswa_id)
with check (auth.uid() = mahasiswa_id);

create or replace function public.buat_mahasiswa()
returns trigger as $$
begin
  insert into public.mahasiswa (mahasiswa_id, nama, nim, email, password_hash)
  values (new.id, new.raw_user_meta_data->>'nama', new.raw_user_meta_data->>'nim', new.email, new.encrypted_password);
  return new;
end;
$$ language plpgsql security definer set search_path = public;

create trigger setelah_daftar
after insert on auth.users
for each row execute function public.buat_mahasiswa();

create or replace function public.email_dari_nim(p_nim text)
returns text as $$
  select email from public.mahasiswa where nim = p_nim;
$$ language sql security definer set search_path = public stable;

grant execute on function public.email_dari_nim(text) to anon, authenticated;

create or replace view public.profil_pelapor as
select mahasiswa_id, nama, nim, prodi from public.mahasiswa;

grant select on public.profil_pelapor to authenticated;

create table if not exists public.pencari (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nama text not null,
  no_hp text,
  kategori text not null default 'Lainnya'
    check (kategori in ('Dompet', 'Elektronik', 'Kunci', 'Tas', 'Dokumen', 'Lainnya')),
  nama_barang text not null,
  tanggal_hilang date not null check (tanggal_hilang <= current_date),
  lokasi_hilang text not null,
  deskripsi text,
  status text not null default 'dicari'
    check (status in ('dicari', 'ditemukan', 'kadaluarsa')),
  expired_at timestamptz not null default (now() + interval '5 days'),
  created_at timestamptz default now()
);

create table if not exists public.penemu (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nama text not null,
  no_hp text,
  kategori text not null default 'Lainnya'
    check (kategori in ('Dompet', 'Elektronik', 'Kunci', 'Tas', 'Dokumen', 'Lainnya')),
  nama_barang text not null,
  tanggal_ditemukan date not null check (tanggal_ditemukan <= current_date),
  lokasi_ditemukan text not null,
  deskripsi text,
  status text not null default 'tersedia'
    check (status in ('tersedia', 'diverifikasi', 'menunggu_serah_terima', 'sudah_diambil', 'kadaluarsa')),
  expired_at timestamptz not null default (now() + interval '5 days'),
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz default now()
);

create table if not exists public.foto (
  id uuid primary key default gen_random_uuid(),
  pencari_id uuid references public.pencari(id) on delete cascade,
  penemu_id uuid references public.penemu(id) on delete cascade,
  storage_path text not null,
  urutan smallint not null default 1 check (urutan between 1 and 3),
  created_at timestamptz default now(),
  constraint foto_satu_pemilik
    check (num_nonnulls(pencari_id, penemu_id) = 1)
);

-- Tambal kolom yang mungkin hilang jika tabel lama dibuat dari versi skema sebelumnya
alter table public.pencari
    add column if not exists user_id uuid references auth.users(id) on delete cascade,
    add column if not exists nama text,
    add column if not exists no_hp text,
    add column if not exists kategori text default 'Lainnya',
    add column if not exists nama_barang text,
    add column if not exists tanggal_hilang date,
    add column if not exists lokasi_hilang text,
    add column if not exists deskripsi text,
    add column if not exists status text default 'dicari',
    add column if not exists created_at timestamptz default now();

alter table public.penemu
    add column if not exists user_id uuid references auth.users(id) on delete cascade,
    add column if not exists nama text,
    add column if not exists no_hp text,
    add column if not exists kategori text default 'Lainnya',
    add column if not exists nama_barang text,
    add column if not exists tanggal_ditemukan date,
    add column if not exists lokasi_ditemukan text,
    add column if not exists deskripsi text,
    add column if not exists status text default 'tersedia',
    add column if not exists created_at timestamptz default now();

alter table public.foto
    add column if not exists pencari_id uuid references public.pencari(id) on delete cascade,
    add column if not exists penemu_id uuid references public.penemu(id) on delete cascade,
    add column if not exists storage_path text,
    add column if not exists created_at timestamptz default now();

alter table public.pencari add column if not exists expired_at timestamptz;
update public.pencari
   set expired_at = coalesce(created_at, now()) + interval '5 days'
 where expired_at is null;
alter table public.pencari
    alter column expired_at set default (now() + interval '5 days'),
    alter column expired_at set not null;

alter table public.penemu add column if not exists expired_at timestamptz;
update public.penemu
   set expired_at = coalesce(created_at, now()) + interval '5 days'
 where expired_at is null;
alter table public.penemu
    alter column expired_at set default (now() + interval '5 days'),
    alter column expired_at set not null;

alter table public.penemu
    add column if not exists verified_by uuid references auth.users(id) on delete set null,
    add column if not exists verified_at timestamptz;

update public.pencari set kategori = 'Dompet'  where kategori = 'Dompet/Tas';
update public.pencari set kategori = 'Lainnya' where kategori = 'Pakaian';
update public.penemu  set kategori = 'Dompet'  where kategori = 'Dompet/Tas';
update public.penemu  set kategori = 'Lainnya' where kategori = 'Pakaian';

alter table public.pencari drop constraint if exists pencari_kategori_check;
alter table public.pencari
    add constraint pencari_kategori_check
    check (kategori in ('Dompet', 'Elektronik', 'Kunci', 'Tas', 'Dokumen', 'Lainnya'));

alter table public.penemu drop constraint if exists penemu_kategori_check;
alter table public.penemu
    add constraint penemu_kategori_check
    check (kategori in ('Dompet', 'Elektronik', 'Kunci', 'Tas', 'Dokumen', 'Lainnya'));

alter table public.pencari drop constraint if exists pencari_status_check;
alter table public.pencari
    add constraint pencari_status_check
    check (status in ('dicari', 'ditemukan', 'kadaluarsa'));

alter table public.penemu drop constraint if exists penemu_status_check;
alter table public.penemu
    add constraint penemu_status_check
    check (status in ('tersedia', 'diverifikasi', 'menunggu_serah_terima', 'sudah_diambil', 'kadaluarsa'));

alter table public.foto add column if not exists urutan smallint not null default 1;
alter table public.foto drop constraint if exists foto_urutan_check;
alter table public.foto
    add constraint foto_urutan_check check (urutan between 1 and 3);

create index if not exists idx_pencari_user_id  on public.pencari (user_id);
create index if not exists idx_pencari_kategori on public.pencari (kategori);
create index if not exists idx_penemu_user_id   on public.penemu (user_id);
create index if not exists idx_penemu_kategori  on public.penemu (kategori);
create index if not exists idx_foto_pencari_id  on public.foto (pencari_id);
create index if not exists idx_foto_penemu_id   on public.foto (penemu_id);

create unique index if not exists uq_foto_pencari_urutan
    on public.foto (pencari_id, urutan) where pencari_id is not null;
create unique index if not exists uq_foto_penemu_urutan
    on public.foto (penemu_id, urutan) where penemu_id is not null;
create unique index if not exists uq_foto_storage_path
    on public.foto (storage_path);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'item-photos',
  'item-photos',
  true,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update set
  file_size_limit = 5242880,
  allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

alter table public.pencari enable row level security;
alter table public.penemu enable row level security;
alter table public.foto enable row level security;

drop policy if exists "pencari dilihat user login" on public.pencari;
create policy "pencari dilihat user login"
  on public.pencari for select to authenticated
  using (true);

drop policy if exists "pencari tambah data sendiri" on public.pencari;
create policy "pencari tambah data sendiri"
  on public.pencari for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "pencari ubah data sendiri" on public.pencari;
create policy "pencari ubah data sendiri"
  on public.pencari for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "pencari hapus data sendiri" on public.pencari;
create policy "pencari hapus data sendiri"
  on public.pencari for delete to authenticated
  using (auth.uid() = user_id);

drop policy if exists "penemu dilihat user login" on public.penemu;
create policy "penemu dilihat user login"
  on public.penemu for select to authenticated
  using (true);

drop policy if exists "penemu tambah data sendiri" on public.penemu;
create policy "penemu tambah data sendiri"
  on public.penemu for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "penemu ubah data sendiri" on public.penemu;
create policy "penemu ubah data sendiri"
  on public.penemu for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "penemu hapus data sendiri" on public.penemu;
create policy "penemu hapus data sendiri"
  on public.penemu for delete to authenticated
  using (auth.uid() = user_id);

drop policy if exists "foto dilihat user login" on public.foto;
create policy "foto dilihat user login"
  on public.foto for select to authenticated
  using (true);

drop policy if exists "tambah foto milik sendiri" on public.foto;
create policy "tambah foto milik sendiri"
  on public.foto for insert to authenticated
  with check (
    exists (
      select 1 from public.pencari p
      where p.id = pencari_id and p.user_id = auth.uid()
    )
    or
    exists (
      select 1 from public.penemu n
      where n.id = penemu_id and n.user_id = auth.uid()
    )
  );

drop policy if exists "hapus foto milik sendiri" on public.foto;
create policy "hapus foto milik sendiri"
  on public.foto for delete to authenticated
  using (
    exists (
      select 1 from public.pencari p
      where p.id = pencari_id and p.user_id = auth.uid()
    )
    or
    exists (
      select 1 from public.penemu n
      where n.id = penemu_id and n.user_id = auth.uid()
    )
  );

drop policy if exists "item-photos dilihat publik" on storage.objects;
create policy "item-photos dilihat publik"
  on storage.objects for select
  using (bucket_id = 'item-photos');

drop policy if exists "item-photos upload folder sendiri" on storage.objects;
create policy "item-photos upload folder sendiri"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'item-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "item-photos update folder sendiri" on storage.objects;
create policy "item-photos update folder sendiri"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'item-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'item-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "item-photos hapus file sendiri" on storage.objects;
create policy "item-photos hapus file sendiri"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'item-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop view if exists public.laporan_publik;
create view public.laporan_publik as
select
    'found'::text as type,
    p.id,
    p.nama_barang as name,
    p.kategori as category,
    p.lokasi_ditemukan as place,
    p.tanggal_ditemukan as event_date,
    p.status,
    p.created_at,
    p.expired_at,
    coalesce(ft.foto, '{}'::text[]) as foto
from public.penemu p
left join lateral (
    select array_agg(f.storage_path order by f.urutan, f.created_at) as foto
    from public.foto f
    where f.penemu_id = p.id
) ft on true
where p.status = 'tersedia'
  and p.expired_at > now()

union all

select
    'lost'::text,
    c.id,
    c.nama_barang,
    c.kategori,
    c.lokasi_hilang,
    c.tanggal_hilang,
    c.status,
    c.created_at,
    c.expired_at,
    coalesce(ft.foto, '{}'::text[])
from public.pencari c
left join lateral (
    select array_agg(f.storage_path order by f.urutan, f.created_at) as foto
    from public.foto f
    where f.pencari_id = c.id
) ft on true
where c.status = 'dicari'
  and c.expired_at > now();

revoke all on public.laporan_publik from anon, authenticated;
grant select on public.laporan_publik to anon, authenticated;

-- =====================================================================
-- NOTIFIKASI (Lost & Found UPI)
-- Jalankan SETELAH bagian Mahasiswa dan Laporan (pencari, penemu, foto)
-- =====================================================================

-- 1. Bersihkan objek lama jika dijalankan ulang
drop view if exists public.notifikasi_detail;

drop trigger if exists trg_notif_penemu_insert on public.penemu;
drop trigger if exists trg_notif_penemu_status on public.penemu;
drop trigger if exists trg_notif_pencari_insert on public.pencari;
drop trigger if exists trg_notif_pencari_status on public.pencari;

drop function if exists public.fn_notif_penemu_insert();
drop function if exists public.fn_notif_penemu_status();
drop function if exists public.fn_notif_pencari_insert();
drop function if exists public.fn_notif_pencari_status();
drop function if exists public.proses_notifikasi_kadaluarsa();

-- 1a. Tabel notifikasi lama (punya kolom yang tidak dikenal, mis. 'aksi') dibuat ulang.
--     Tabel lama bisa membawa aturan, relasi, atau trigger sisa yang membuat
--     pengajuan Terima / Tolak gagal. Hanya terjadi bila ada kolom asing.
do $$
begin
  if to_regclass('public.notifikasi') is not null
     and exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'notifikasi'
         and column_name not in ('id', 'user_id', 'penemu_id', 'pencari_id', 'klaim_id',
                                 'tipe_notifikasi', 'judul', 'pesan', 'is_dibaca', 'created_at')
     )
  then
    drop table public.notifikasi cascade;
    raise notice 'Tabel notifikasi lama dibuat ulang.';
  end if;
end $$;

-- 1b. Buang trigger sisa versi lama pada tabel penemu dan pencari.
--     Trigger yang benar dipasang ulang di bawah (notifikasi) dan di BAGIAN 2 (kuota).
do $$
declare
  r record;
begin
  for r in
    select c.relname::text as tabel, t.tgname::text as nama
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname in ('penemu', 'pencari')
      and not t.tgisinternal
  loop
    execute format('drop trigger if exists %I on public.%I', r.nama, r.tabel);
    raise notice 'Trigger lama dibuang: %.%', r.tabel, r.nama;
  end loop;
end $$;

-- 2. Tabel notifikasi (4 notif penemu & 4 notif pemilik/pencari)
create table if not exists public.notifikasi (
  id uuid primary key default gen_random_uuid(),

  -- Penerima notifikasi (relasi ke mahasiswa; mahasiswa_id = auth.users.id)
  user_id uuid not null
    references public.mahasiswa (mahasiswa_id) on delete cascade,

  -- Referensi laporan (mengikuti pola tabel foto)
  penemu_id  uuid references public.penemu (id)  on delete set null,
  pencari_id uuid references public.pencari (id) on delete set null,

  -- Jenis & isi notifikasi
  tipe_notifikasi text not null
    check (tipe_notifikasi in (
      'penemu_laporan_dibuat',
      'penemu_barang_diambil',
      'penemu_peringatan_kadaluarsa',
      'penemu_dihapus_kadaluarsa',
      'pemilik_laporan_dibuat',
      'pemilik_barang_ditemukan',
      'pemilik_peringatan_kadaluarsa',
      'pemilik_dihapus_kadaluarsa'
    )),
  judul text not null,
  pesan text not null,

  -- Status & waktu
  is_dibaca  boolean not null default false,
  created_at timestamptz not null default now(),

  constraint notifikasi_satu_sumber
    check (num_nonnulls(penemu_id, pencari_id) <= 1)
);

-- Tambal kolom yang mungkin hilang jika tabel notifikasi lama dibuat dari versi sebelumnya
alter table public.notifikasi
    add column if not exists penemu_id  uuid references public.penemu (id)  on delete set null,
    add column if not exists pencari_id uuid references public.pencari (id) on delete set null,
    add column if not exists tipe_notifikasi text,
    add column if not exists judul text,
    add column if not exists pesan text,
    add column if not exists is_dibaca boolean not null default false,
    add column if not exists created_at timestamptz not null default now();

-- 1c. Longgarkan kolom sisa dari tabel lama.
--     Tabel lama bisa punya kolom tambahan yang NOT NULL tanpa nilai bawaan
--     (contoh: notifikasi.aksi). Kolom itu tidak dipakai skema ini, tetapi
--     membuat INSERT dari trigger gagal. Kolom yang memang dipakai skema ini
--     TIDAK diubah. Data tidak dihapus. Kolom yang dilonggarkan dicetak
--     sebagai NOTICE di hasil query.
do $$
declare
  r record;
begin
  for r in
    select c.table_name::text as tabel, c.column_name::text as kolom
    from information_schema.columns c
    where c.table_schema = 'public'
      and c.table_name in ('mahasiswa', 'pencari', 'penemu', 'foto', 'notifikasi')
      and c.is_nullable = 'NO'
      and c.column_default is null
      and c.is_identity = 'NO'
      and (c.table_name::text, c.column_name::text) not in (
        values
          ('mahasiswa', 'mahasiswa_id'), ('mahasiswa', 'nama'), ('mahasiswa', 'nim'),
          ('mahasiswa', 'email'), ('mahasiswa', 'password_hash'),
          ('pencari', 'user_id'), ('pencari', 'nama'), ('pencari', 'nama_barang'),
          ('pencari', 'tanggal_hilang'), ('pencari', 'lokasi_hilang'),
          ('penemu', 'user_id'), ('penemu', 'nama'), ('penemu', 'nama_barang'),
          ('penemu', 'tanggal_ditemukan'), ('penemu', 'lokasi_ditemukan'),
          ('foto', 'storage_path'),
          ('notifikasi', 'user_id'), ('notifikasi', 'tipe_notifikasi'),
          ('notifikasi', 'judul'), ('notifikasi', 'pesan')
      )
  loop
    execute format('alter table public.%I alter column %I drop not null', r.tabel, r.kolom);
    raise notice 'NOT NULL dilonggarkan: %.%', r.tabel, r.kolom;
  end loop;
end $$;

create index if not exists idx_notifikasi_user_id    on public.notifikasi (user_id);
create index if not exists idx_notifikasi_created_at on public.notifikasi (created_at desc);
create index if not exists idx_notifikasi_penemu_id  on public.notifikasi (penemu_id);
create index if not exists idx_notifikasi_pencari_id on public.notifikasi (pencari_id);
create index if not exists idx_notifikasi_belum_dibaca
  on public.notifikasi (user_id) where is_dibaca = false;

-- 3. Row Level Security
alter table public.notifikasi enable row level security;

drop policy if exists "notifikasi dilihat pemilik akun" on public.notifikasi;
create policy "notifikasi dilihat pemilik akun"
  on public.notifikasi for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "notifikasi dibuat oleh user login" on public.notifikasi;
create policy "notifikasi dibuat oleh user login"
  on public.notifikasi for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "notifikasi ditandai dibaca pemilik akun" on public.notifikasi;
create policy "notifikasi ditandai dibaca pemilik akun"
  on public.notifikasi for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "notifikasi dihapus pemilik akun" on public.notifikasi;
create policy "notifikasi dihapus pemilik akun"
  on public.notifikasi for delete to authenticated
  using (auth.uid() = user_id);

-- 4. Trigger: laporan penemuan dibuat
create or replace function public.fn_notif_penemu_insert()
returns trigger as $$
begin
  insert into public.notifikasi (user_id, penemu_id, tipe_notifikasi, judul, pesan)
  values (
    new.user_id,
    new.id,
    'penemu_laporan_dibuat',
    'Laporan Penemuan Berhasil Dibuat',
    'Laporan penemuan barang "' || new.nama_barang || '" berhasil dibuat dan akan aktif selama 5 hari.'
  );
  return new;
end;
$$ language plpgsql security definer set search_path = public;

create trigger trg_notif_penemu_insert
after insert on public.penemu
for each row
execute function public.fn_notif_penemu_insert();

-- 5. Trigger: barang temuan sudah diambil
create or replace function public.fn_notif_penemu_status()
returns trigger as $$
begin
  if old.status is distinct from new.status and new.status = 'sudah_diambil' then
    insert into public.notifikasi (user_id, penemu_id, tipe_notifikasi, judul, pesan)
    values (
      new.user_id,
      new.id,
      'penemu_barang_diambil',
      'Barang Berhasil Diambil',
      'Terima kasih! Barang temuan "' || new.nama_barang || '" telah berhasil diambil oleh pemiliknya.'
    );
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

create trigger trg_notif_penemu_status
after update of status on public.penemu
for each row
execute function public.fn_notif_penemu_status();

-- 6. Trigger: laporan pencarian (pemilik) dibuat
create or replace function public.fn_notif_pencari_insert()
returns trigger as $$
begin
  insert into public.notifikasi (user_id, pencari_id, tipe_notifikasi, judul, pesan)
  values (
    new.user_id,
    new.id,
    'pemilik_laporan_dibuat',
    'Laporan Pencarian Berhasil Dibuat',
    'Laporan pencarian barang "' || new.nama_barang || '" berhasil dibuat dan akan aktif selama 5 hari.'
  );
  return new;
end;
$$ language plpgsql security definer set search_path = public;

create trigger trg_notif_pencari_insert
after insert on public.pencari
for each row
execute function public.fn_notif_pencari_insert();

-- 7. Trigger: barang hilang sudah ditemukan
create or replace function public.fn_notif_pencari_status()
returns trigger as $$
begin
  if old.status is distinct from new.status and new.status = 'ditemukan' then
    insert into public.notifikasi (user_id, pencari_id, tipe_notifikasi, judul, pesan)
    values (
      new.user_id,
      new.id,
      'pemilik_barang_ditemukan',
      'Barang Berhasil Ditemukan',
      'Kabar baik! Barang hilang "' || new.nama_barang || '" telah ditandai berhasil ditemukan.'
    );
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

create trigger trg_notif_pencari_status
after update of status on public.pencari
for each row
execute function public.fn_notif_pencari_status();

-- 8. Pengingat H-1 & penghapusan otomatis laporan kadaluarsa
--    (memakai kolom expired_at, default 5 hari setelah dibuat)
create or replace function public.proses_notifikasi_kadaluarsa()
returns void as $$
begin
  -- Peringatan H-1 laporan penemu
  insert into public.notifikasi (user_id, penemu_id, tipe_notifikasi, judul, pesan)
  select
    p.user_id,
    p.id,
    'penemu_peringatan_kadaluarsa',
    'Laporan Penemuan Akan Kadaluarsa Besok',
    'Laporan penemuan "' || p.nama_barang || '" akan kadaluarsa dalam 1 hari (batas 5 hari). Silakan buat laporan baru jika barang belum diambil.'
  from public.penemu p
  where p.status = 'tersedia'
    and p.expired_at > now()
    and p.expired_at <= (now() + interval '1 day')
    and not exists (
      select 1 from public.notifikasi n
      where n.penemu_id = p.id and n.tipe_notifikasi = 'penemu_peringatan_kadaluarsa'
    );

  -- Pemberitahuan laporan penemu dihapus karena kadaluarsa
  insert into public.notifikasi (user_id, tipe_notifikasi, judul, pesan)
  select
    p.user_id,
    'penemu_dihapus_kadaluarsa',
    'Laporan Penemuan Dihapus (Kadaluarsa)',
    'Laporan penemuan "' || p.nama_barang || '" telah melewati batas 5 hari sejak dibuat dan dihapus dari sistem.'
  from public.penemu p
  where p.expired_at <= now();

  perform public.tutup_chat_laporan(x.id)
  from public.penemu x
  where x.expired_at <= now();

  delete from public.penemu
  where expired_at <= now();

  -- Peringatan H-1 laporan pencari/pemilik
  insert into public.notifikasi (user_id, pencari_id, tipe_notifikasi, judul, pesan)
  select
    c.user_id,
    c.id,
    'pemilik_peringatan_kadaluarsa',
    'Laporan Pencarian Akan Kadaluarsa Besok',
    'Laporan pencarian "' || c.nama_barang || '" akan kadaluarsa dalam 1 hari (batas 5 hari). Silakan buat laporan baru jika barang belum ditemukan.'
  from public.pencari c
  where c.status = 'dicari'
    and c.expired_at > now()
    and c.expired_at <= (now() + interval '1 day')
    and not exists (
      select 1 from public.notifikasi n
      where n.pencari_id = c.id and n.tipe_notifikasi = 'pemilik_peringatan_kadaluarsa'
    );

  -- Pemberitahuan laporan pencari/pemilik dihapus karena kadaluarsa
  insert into public.notifikasi (user_id, tipe_notifikasi, judul, pesan)
  select
    c.user_id,
    'pemilik_dihapus_kadaluarsa',
    'Laporan Pencarian Dihapus (Kadaluarsa)',
    'Laporan pencarian "' || c.nama_barang || '" telah melewati batas 5 hari sejak dibuat dan dihapus dari sistem.'
  from public.pencari c
  where c.expired_at <= now();

  perform public.tutup_chat_laporan(x.id)
  from public.pencari x
  where x.expired_at <= now();

  delete from public.pencari
  where expired_at <= now();
end;
$$ language plpgsql security definer set search_path = public;

-- 10. (Opsional) Jadwalkan otomatis tiap jam dengan pg_cron
--     Aktifkan dulu extension pg_cron di Supabase (Database > Extensions)
-- select cron.schedule(
--   'notif-kadaluarsa',
--   '0 * * * *',
--   $$select public.proses_notifikasi_kadaluarsa()$$
-- );

-- =====================================================================
-- BAGIAN 2 : (dari schema2)
-- =====================================================================

-- =====================================================================
-- schema2.sql  (Temulang)  -  PATCH, jalankan SETELAH schema1.sql
-- Aman dijalankan berulang kali dan TIDAK menghapus akun / data mahasiswa.
--
-- Tujuan:
--   1. Laporan disimpan di database (bukan localStorage), jadi setiap
--      laporan terikat ke akun pembuatnya (kolom user_id).
--   2. Semua akun yang login bisa MELIHAT laporan akun lain, tetapi hanya
--      pemilik laporan yang bisa mengubah / menghapusnya (RLS dari schema1).
--   3. Kuota 2 laporan per akun per hari dijaga oleh database.
--   4. Beranda membaca dari view, bukan dari data contoh.
-- =====================================================================

-- 0. (OPSIONAL) Bersihkan data percobaan yang pernah masuk ke tabel laporan.
--    Hapus tanda "--" di 3 baris ini kalau ingin mulai dari nol.
-- delete from public.foto;
-- delete from public.pencari;
-- delete from public.penemu;

-- 1. Kolom jam kejadian (form laporan punya input tanggal DAN jam)
alter table public.pencari add column if not exists waktu_kejadian time;
alter table public.penemu  add column if not exists waktu_kejadian time;

-- 2. Perbaiki cek tanggal: pakai zona waktu WIB.
--    (current_date bawaan memakai UTC, jadi laporan jam 00.00-07.00 WIB
--     bisa ditolak karena dianggap "tanggal di masa depan")
alter table public.pencari drop constraint if exists pencari_tanggal_hilang_check;
alter table public.pencari
    add constraint pencari_tanggal_hilang_check
    check (tanggal_hilang <= (now() at time zone 'Asia/Jakarta')::date);

alter table public.penemu drop constraint if exists penemu_tanggal_ditemukan_check;
alter table public.penemu
    add constraint penemu_tanggal_ditemukan_check
    check (tanggal_ditemukan <= (now() at time zone 'Asia/Jakarta')::date);

-- 3. Kuota laporan: maksimal 2 laporan per akun per hari (penemu + pencari digabung)
create or replace function public.fn_batas_laporan_harian()
returns trigger as $$
declare
  awal_hari timestamptz :=
    date_trunc('day', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta';
  total int;
begin
  select
    (select count(*) from public.pencari where user_id = new.user_id and created_at >= awal_hari)
  + (select count(*) from public.penemu  where user_id = new.user_id and created_at >= awal_hari)
  into total;

  if total >= 2 then
    raise exception 'KUOTA_LAPORAN_HABIS: maksimal 2 laporan per hari';
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists trg_batas_laporan_pencari on public.pencari;
create trigger trg_batas_laporan_pencari
before insert on public.pencari
for each row execute function public.fn_batas_laporan_harian();

drop trigger if exists trg_batas_laporan_penemu on public.penemu;
create trigger trg_batas_laporan_penemu
before insert on public.penemu
for each row execute function public.fn_batas_laporan_harian();

-- 4. Sisa kuota akun yang sedang login (dipakai untuk teks di form laporan)
create or replace function public.sisa_kuota_laporan()
returns int as $$
  select greatest(0, 2 - (
    (select count(*) from public.pencari
      where user_id = auth.uid()
        and created_at >= date_trunc('day', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta')
  + (select count(*) from public.penemu
      where user_id = auth.uid()
        and created_at >= date_trunc('day', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta')
  ))::int;
$$ language sql stable security definer set search_path = public;

revoke all on function public.sisa_kuota_laporan() from public, anon;
grant execute on function public.sisa_kuota_laporan() to authenticated;

-- 5. View untuk BERANDA (user yang sudah login).
--    Semua laporan aktif milik SEMUA akun, lengkap dengan user_id supaya
--    tombol "Hapus laporan" hanya muncul di laporan milik sendiri.
--    Nomor WA & data pelapor tidak ikut, itu hanya ada di laporan_detail.
drop view if exists public.laporan_beranda;
create view public.laporan_beranda with (security_invoker = true) as
select
    'found'::text as type,
    p.id,
    p.user_id,
    p.nama_barang as name,
    p.kategori as category,
    p.lokasi_ditemukan as place,
    p.tanggal_ditemukan as event_date,
    p.status,
    p.created_at,
    p.expired_at,
    coalesce(ft.foto, '{}'::text[]) as foto
from public.penemu p
left join lateral (
    select array_agg(f.storage_path order by f.urutan, f.created_at) as foto
    from public.foto f
    where f.penemu_id = p.id
) ft on true
where p.status = 'tersedia'
  and p.expired_at > now()

union all

select
    'lost'::text,
    c.id,
    c.user_id,
    c.nama_barang,
    c.kategori,
    c.lokasi_hilang,
    c.tanggal_hilang,
    c.status,
    c.created_at,
    c.expired_at,
    coalesce(ft.foto, '{}'::text[])
from public.pencari c
left join lateral (
    select array_agg(f.storage_path order by f.urutan, f.created_at) as foto
    from public.foto f
    where f.pencari_id = c.id
) ft on true
where c.status = 'dicari'
  and c.expired_at > now();

revoke all on public.laporan_beranda from anon, authenticated;
grant select on public.laporan_beranda to authenticated;

-- 6. View DETAIL: ditambah kolom waktu_kejadian
drop view if exists public.laporan_detail;
create view public.laporan_detail with (security_invoker = true) as
select
    'found'::text as type,
    p.id,
    p.user_id,
    p.nama_barang as name,
    p.kategori as category,
    p.lokasi_ditemukan as place,
    p.tanggal_ditemukan as event_date,
    p.waktu_kejadian as event_time,
    p.deskripsi as description,
    p.status,
    p.created_at,
    p.expired_at,
    coalesce(pf.nama, p.nama) as pelapor_nama,
    pf.nim as pelapor_nim,
    pf.prodi as pelapor_prodi,
    coalesce(ft.foto, '{}'::text[]) as foto
from public.penemu p
left join public.profil_pelapor pf on pf.mahasiswa_id = p.user_id
left join lateral (
    select array_agg(f.storage_path order by f.urutan, f.created_at) as foto
    from public.foto f
    where f.penemu_id = p.id
) ft on true

union all

select
    'lost'::text,
    c.id,
    c.user_id,
    c.nama_barang,
    c.kategori,
    c.lokasi_hilang,
    c.tanggal_hilang,
    c.waktu_kejadian,
    c.deskripsi,
    c.status,
    c.created_at,
    c.expired_at,
    coalesce(pf.nama, c.nama),
    pf.nim,
    pf.prodi,
    coalesce(ft.foto, '{}'::text[])
from public.pencari c
left join public.profil_pelapor pf on pf.mahasiswa_id = c.user_id
left join lateral (
    select array_agg(f.storage_path order by f.urutan, f.created_at) as foto
    from public.foto f
    where f.pencari_id = c.id
) ft on true;

revoke all on public.laporan_detail from anon, authenticated;
grant select on public.laporan_detail to authenticated;

-- 7. Pastikan laporan_publik (halaman depan, belum login) tetap bisa dibaca
grant select on public.laporan_publik to anon, authenticated;

-- 8. Izin tabel untuk akun yang login.
--    RLS hanya membatasi BARIS; tanpa GRANT ini muncul error
--    "permission denied for table pencari". Siapa boleh apa tetap diatur policy RLS.
grant select, insert, update, delete on public.pencari    to authenticated;
grant select, insert, update, delete on public.penemu     to authenticated;
grant select, insert, update, delete on public.foto       to authenticated;
grant select, insert, update, delete on public.notifikasi to authenticated;

-- Muat ulang cache skema API Supabase (agar kolom/tabel/fungsi baru langsung dikenali)

-- =====================================================================
-- BAGIAN 3 : (dari schema3)
-- =====================================================================

-- =====================================================================
-- schema3.sql  (Temulang)  -  PATCH, jalankan SETELAH schema1.sql & schema2.sql
-- Aman dijalankan berulang kali. TIDAK menghapus akun / laporan.
--
-- Alur yang dibuat:
--   1. Akun 2 membuka laporan akun 1 lalu menekan "Konfirmasi"
--        -> tercatat di tabel klaim (status 'menunggu')
--        -> akun 1 mendapat notifikasi "Seseorang ingin menghubungimu"
--           dengan pilihan Terima / Tolak.
--   2. Akun 1 menekan Terima / Tolak
--        -> akun 2 mendapat notifikasi "Pengajuanmu diterima" / "ditolak".
--   3. Di Profil, akun 1 melihat laporannya sendiri dan menekan "Konfirmasi"
--        -> laporan otomatis terhapus, tampil "Laporan telah dikonfirmasi".
-- =====================================================================

-- 0. PERBAIKAN: jika tabel klaim lama (struktur berbeda) masih ada, buang dulu.
--    Hanya dijalankan kalau kolom pemilik_id / pengaju_id TIDAK ada, atau ada kolom yang
--    tidak dikenal, jadi tabel klaim yang sudah benar (beserta datanya) TIDAK akan terhapus.
do $$
begin
  if to_regclass('public.klaim') is not null
     and (
       not exists (select 1 from information_schema.columns
                   where table_schema = 'public' and table_name = 'klaim' and column_name = 'pemilik_id')
       or not exists (select 1 from information_schema.columns
                   where table_schema = 'public' and table_name = 'klaim' and column_name = 'pengaju_id')
       or exists (select 1 from information_schema.columns
                   where table_schema = 'public' and table_name = 'klaim'
                     and column_name not in ('id', 'laporan_tipe', 'laporan_id', 'nama_barang',
                                             'pemilik_id', 'pengaju_id', 'status', 'created_at', 'dijawab_at'))
     )
  then
    drop table public.klaim cascade;  -- ikut melepas FK notifikasi.klaim_id (dipasang lagi di bawah)
  end if;
end $$;

-- 1. Tabel pengajuan konfirmasi
create table if not exists public.klaim (
  id           uuid primary key default gen_random_uuid(),
  laporan_tipe text not null check (laporan_tipe in ('found', 'lost')),
  laporan_id   uuid not null,          -- id di penemu / pencari (tanpa FK: riwayat tetap ada
                                       -- walau laporan sudah dihapus)
  nama_barang  text not null,
  pemilik_id   uuid not null references public.mahasiswa (mahasiswa_id) on delete cascade,
  pengaju_id   uuid not null references public.mahasiswa (mahasiswa_id) on delete cascade,
  status       text not null default 'menunggu'
    check (status in ('menunggu', 'diterima', 'ditolak', 'selesai')),
  created_at   timestamptz not null default now(),
  dijawab_at   timestamptz,
  constraint klaim_satu_per_pengaju unique (laporan_id, pengaju_id),
  constraint klaim_bukan_diri_sendiri check (pemilik_id <> pengaju_id)
);

create index if not exists idx_klaim_pemilik on public.klaim (pemilik_id);
create index if not exists idx_klaim_pengaju on public.klaim (pengaju_id);

alter table public.klaim enable row level security;

drop policy if exists "klaim dilihat pemilik dan pengaju" on public.klaim;
create policy "klaim dilihat pemilik dan pengaju"
  on public.klaim for select to authenticated
  using (auth.uid() = pemilik_id or auth.uid() = pengaju_id);

-- Tidak ada policy insert/update/delete: perubahan HANYA lewat fungsi di bawah.
revoke all on public.klaim from anon, authenticated;
grant select on public.klaim to authenticated;

-- 2. Notifikasi: tipe baru + kolom klaim_id
alter table public.notifikasi
  add column if not exists klaim_id uuid references public.klaim (id) on delete set null;
create index if not exists idx_notifikasi_klaim_id on public.notifikasi (klaim_id);

-- Pastikan FK notifikasi.klaim_id -> klaim(id) ada (bisa hilang setelah tabel klaim lama dibuang)
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.notifikasi'::regclass
      and contype = 'f'
      and confrelid = 'public.klaim'::regclass
  ) then
    alter table public.notifikasi
      add constraint notifikasi_klaim_id_fkey
      foreign key (klaim_id) references public.klaim (id) on delete set null;
  end if;
end $$;

alter table public.notifikasi drop constraint if exists notifikasi_tipe_notifikasi_check;
alter table public.notifikasi
  add constraint notifikasi_tipe_notifikasi_check
  check (tipe_notifikasi in (
    'penemu_laporan_dibuat',
    'penemu_barang_diambil',
    'penemu_peringatan_kadaluarsa',
    'penemu_dihapus_kadaluarsa',
    'pemilik_laporan_dibuat',
    'pemilik_barang_ditemukan',
    'pemilik_peringatan_kadaluarsa',
    'pemilik_dihapus_kadaluarsa',
    'klaim_masuk',
    'klaim_diterima',
    'klaim_ditolak',
    'laporan_dikonfirmasi'
  ));

-- 3. Akun 2 menekan "Konfirmasi" di laporan akun lain
create or replace function public.ajukan_konfirmasi(p_tipe text, p_id uuid)
returns uuid as $$
declare
  v_me     uuid := auth.uid();
  v_owner  uuid;
  v_nama   text;
  v_status text;
  v_exp    timestamptz;
  v_aktif  text;
  v_klaim  uuid;
begin
  if v_me is null then
    raise exception 'BELUM_LOGIN';
  end if;

  if p_tipe = 'found' then
    select user_id, nama_barang, status, expired_at
      into v_owner, v_nama, v_status, v_exp
      from public.penemu where id = p_id;
    v_aktif := 'tersedia';
  elsif p_tipe = 'lost' then
    select user_id, nama_barang, status, expired_at
      into v_owner, v_nama, v_status, v_exp
      from public.pencari where id = p_id;
    v_aktif := 'dicari';
  else
    raise exception 'LAPORAN_TIDAK_ADA';
  end if;

  if v_owner is null then
    raise exception 'LAPORAN_TIDAK_ADA';
  end if;
  if v_owner = v_me then
    raise exception 'LAPORAN_SENDIRI';
  end if;
  if v_status is distinct from v_aktif or v_exp <= now() then
    raise exception 'LAPORAN_TIDAK_AKTIF';
  end if;

  begin
    insert into public.klaim (laporan_tipe, laporan_id, nama_barang, pemilik_id, pengaju_id)
    values (p_tipe, p_id, v_nama, v_owner, v_me)
    returning id into v_klaim;
  exception when unique_violation then
    raise exception 'SUDAH_DIAJUKAN';
  end;

  insert into public.notifikasi
    (user_id, penemu_id, pencari_id, klaim_id, tipe_notifikasi, judul, pesan)
  values (
    v_owner,
    case when p_tipe = 'found' then p_id end,
    case when p_tipe = 'lost'  then p_id end,
    v_klaim,
    'klaim_masuk',
    'Seseorang ingin menghubungimu',
    'Seseorang menekan konfirmasi pada laporan "' || v_nama || '". Terima jika kamu bersedia dihubungi.'
  );

  return v_klaim;
end;
$$ language plpgsql security definer set search_path = public;

revoke all on function public.ajukan_konfirmasi(text, uuid) from public, anon;
grant execute on function public.ajukan_konfirmasi(text, uuid) to authenticated;

-- 4. Akun 1 menekan Terima / Tolak
create or replace function public.jawab_klaim(p_klaim_id uuid, p_terima boolean)
returns text as $$
declare
  v_me   uuid := auth.uid();
  k      public.klaim%rowtype;
  v_cek  uuid;
  v_ada  boolean := false;
  v_baru text;
begin
  select * into k from public.klaim where id = p_klaim_id for update;
  if not found or k.pemilik_id is distinct from v_me then
    raise exception 'KLAIM_TIDAK_DITEMUKAN';
  end if;
  if k.status <> 'menunggu' then
    raise exception 'SUDAH_DIJAWAB';
  end if;

  v_baru := case when p_terima then 'diterima' else 'ditolak' end;
  update public.klaim set status = v_baru, dijawab_at = now() where id = k.id;

  -- cek apakah laporannya masih ada
  if k.laporan_tipe = 'found' then
    select id into v_cek from public.penemu where id = k.laporan_id;
  else
    select id into v_cek from public.pencari where id = k.laporan_id;
  end if;
  v_ada := found;

  insert into public.notifikasi
    (user_id, penemu_id, pencari_id, klaim_id, tipe_notifikasi, judul, pesan)
  values (
    k.pengaju_id,
    case when v_ada and k.laporan_tipe = 'found' then k.laporan_id end,
    case when v_ada and k.laporan_tipe = 'lost'  then k.laporan_id end,
    k.id,
    case when p_terima then 'klaim_diterima' else 'klaim_ditolak' end,
    case when p_terima then 'Pengajuanmu diterima' else 'Pengajuanmu ditolak' end,
    case when p_terima
      then 'Pelapor menerima pengajuanmu untuk "' || k.nama_barang || '". Kamu sekarang bisa mengobrol dengan pelapor lewat ikon chat.'
      else 'Pelapor menolak pengajuanmu untuk "' || k.nama_barang || '".'
    end
  );

  return v_baru;
end;
$$ language plpgsql security definer set search_path = public;

revoke all on function public.jawab_klaim(uuid, boolean) from public, anon;
grant execute on function public.jawab_klaim(uuid, boolean) to authenticated;

-- 5. Pemilik laporan menekan "Konfirmasi" di Profil -> laporan otomatis terhapus
create or replace function public.konfirmasi_laporan(p_tipe text, p_id uuid)
returns void as $$
declare
  v_me    uuid := auth.uid();
  v_owner uuid;
  v_nama  text;
begin
  if p_tipe = 'found' then
    select user_id, nama_barang into v_owner, v_nama from public.penemu where id = p_id;
  elsif p_tipe = 'lost' then
    select user_id, nama_barang into v_owner, v_nama from public.pencari where id = p_id;
  end if;

  if v_owner is null or v_owner is distinct from v_me then
    raise exception 'LAPORAN_TIDAK_DITEMUKAN';
  end if;

  -- pengajuan yang masih menunggu / sudah diterima ditutup, dan riwayat chat-nya dihapus
  perform public.tutup_chat_laporan(p_id);

  insert into public.notifikasi (user_id, tipe_notifikasi, judul, pesan)
  values (
    v_me,
    'laporan_dikonfirmasi',
    'Laporan Telah Dikonfirmasi',
    'Laporan "' || v_nama || '" telah dikonfirmasi dan dihapus dari daftar.'
  );

  -- baris foto ikut terhapus (on delete cascade); file di Storage dihapus oleh aplikasi
  if p_tipe = 'found' then
    delete from public.penemu where id = p_id;
  else
    delete from public.pencari where id = p_id;
  end if;
end;
$$ language plpgsql security definer set search_path = public;

revoke all on function public.konfirmasi_laporan(text, uuid) from public, anon;
grant execute on function public.konfirmasi_laporan(text, uuid) to authenticated;

-- 6. View notifikasi: tambah klaim_id & status pengajuan
drop view if exists public.notifikasi_detail;
create view public.notifikasi_detail with (security_invoker = true) as
select
    n.id,
    n.user_id,
    n.tipe_notifikasi,
    n.judul,
    n.pesan,
    n.is_dibaca,
    n.created_at,

    m.nama  as penerima_nama,
    m.nim   as penerima_nim,
    m.notif as preferensi_notif,

    case when n.penemu_id  is not null then 'found'
         when n.pencari_id is not null then 'lost' end as tipe_laporan,
    coalesce(n.penemu_id, n.pencari_id)                as laporan_id,
    coalesce(pn.nama_barang, pc.nama_barang)           as nama_barang,
    coalesce(pn.kategori,    pc.kategori)              as kategori,
    coalesce(pn.status,      pc.status)                as status_laporan,
    coalesce(pn.expired_at,  pc.expired_at)            as expired_at,

    coalesce(ft.foto, '{}'::text[]) as foto,

    n.klaim_id,
    k.status as klaim_status
from public.notifikasi n
left join public.mahasiswa m  on m.mahasiswa_id = n.user_id
left join public.penemu    pn on pn.id = n.penemu_id
left join public.pencari   pc on pc.id = n.pencari_id
left join public.klaim     k  on k.id  = n.klaim_id
left join lateral (
    select array_agg(f.storage_path order by f.urutan, f.created_at) as foto
    from public.foto f
    where (n.penemu_id  is not null and f.penemu_id  = n.penemu_id)
       or (n.pencari_id is not null and f.pencari_id = n.pencari_id)
) ft on true;

revoke all on public.notifikasi_detail from anon, authenticated;
grant select on public.notifikasi_detail to authenticated;

-- Muat ulang cache skema API Supabase (agar kolom/tabel/fungsi baru langsung dikenali)

-- =====================================================================
-- BAGIAN 4 : ISI ULANG tabel mahasiswa untuk akun Auth yang barisnya hilang
--            (mencegah error foreign key "notifikasi_user_id_fkey")
-- =====================================================================
insert into public.mahasiswa (mahasiswa_id, nama, nim, email, password_hash)
select u.id,
       u.raw_user_meta_data->>'nama',
       u.raw_user_meta_data->>'nim',
       u.email,
       u.encrypted_password
from auth.users u
where not exists (select 1 from public.mahasiswa m where m.mahasiswa_id = u.id)
  and u.raw_user_meta_data->>'nama' is not null
  and u.raw_user_meta_data->>'nim'  is not null
on conflict do nothing;

-- Muat ulang cache skema API Supabase (agar kolom/tabel/fungsi baru langsung dikenali)
notify pgrst, 'reload schema';


-- =====================================================================
-- BAGIAN 5 : CHAT
--
-- Aturan:
--   * Satu percakapan = satu pengajuan (tabel klaim) antara pelapor (akun 1)
--     dan pengaju (akun 2).
--   * Chat BARU aktif setelah pelapor menekan "Terima" (klaim.status = 'diterima').
--     Selama status lain (menunggu / ditolak / selesai), pesan tidak bisa dikirim.
--   * Saat pelapor menekan "Konfirmasi" di Profil, atau laporan kadaluarsa,
--     klaim ditutup ('selesai') dan SEMUA riwayat chat laporan itu dihapus
--     (lihat fungsi tutup_chat_laporan).
-- =====================================================================

-- 1. Tabel pesan
create table if not exists public.pesan (
  id          uuid primary key default gen_random_uuid(),
  klaim_id    uuid not null references public.klaim (id) on delete cascade,
  pengirim_id uuid not null references public.mahasiswa (mahasiswa_id) on delete cascade,
  isi         text not null check (char_length(btrim(isi)) between 1 and 1000),
  dibaca      boolean not null default false,
  created_at  timestamptz not null default now()
);

create index if not exists idx_pesan_klaim_waktu on public.pesan (klaim_id, created_at);
create index if not exists idx_pesan_belum_dibaca on public.pesan (klaim_id) where dibaca = false;

-- 2. Keamanan (RLS)
alter table public.pesan enable row level security;

-- Hanya dua pihak dalam pengajuan itu yang boleh membaca pesannya
drop policy if exists "pesan dibaca peserta" on public.pesan;
create policy "pesan dibaca peserta"
  on public.pesan for select to authenticated
  using (
    exists (
      select 1 from public.klaim k
      where k.id = pesan.klaim_id
        and auth.uid() in (k.pemilik_id, k.pengaju_id)
    )
  );

-- Kirim pesan: harus peserta, atas nama sendiri, dan pengajuan sudah DITERIMA
drop policy if exists "pesan kirim jika diterima" on public.pesan;
create policy "pesan kirim jika diterima"
  on public.pesan for insert to authenticated
  with check (
    pengirim_id = auth.uid()
    and exists (
      select 1 from public.klaim k
      where k.id = klaim_id
        and k.status = 'diterima'
        and auth.uid() in (k.pemilik_id, k.pengaju_id)
    )
  );

-- Penerima boleh menandai pesan lawan bicaranya sebagai sudah dibaca (hanya kolom dibaca)
drop policy if exists "pesan tandai dibaca penerima" on public.pesan;
create policy "pesan tandai dibaca penerima"
  on public.pesan for update to authenticated
  using (
    pengirim_id <> auth.uid()
    and exists (
      select 1 from public.klaim k
      where k.id = pesan.klaim_id
        and auth.uid() in (k.pemilik_id, k.pengaju_id)
    )
  )
  with check (
    pengirim_id <> auth.uid()
  );

revoke all on public.pesan from anon, authenticated;
grant select, insert on public.pesan to authenticated;
grant update (dibaca) on public.pesan to authenticated;

-- 3. Hapus riwayat chat + tutup pengajuan sebuah laporan.
--    Dipanggil oleh konfirmasi_laporan (tombol Konfirmasi di Profil)
--    dan proses_notifikasi_kadaluarsa (laporan kadaluarsa).
create or replace function public.tutup_chat_laporan(p_laporan_id uuid)
returns void as $$
begin
  delete from public.pesan
  where klaim_id in (select id from public.klaim where laporan_id = p_laporan_id);

  update public.klaim
     set status = 'selesai', dijawab_at = coalesce(dijawab_at, now())
   where laporan_id = p_laporan_id
     and status in ('menunggu', 'diterima');
end;
$$ language plpgsql security definer set search_path = public;

revoke all on function public.tutup_chat_laporan(uuid) from public, anon, authenticated;

-- 4. Daftar percakapan aktif milik akun yang login
--    (hanya pengajuan berstatus 'diterima'; nama lawan bicara dari profil_pelapor)
drop view if exists public.chat_percakapan;
create view public.chat_percakapan with (security_invoker = true) as
select
  k.id as klaim_id,
  k.laporan_tipe,
  k.laporan_id,
  k.nama_barang,
  case when k.pemilik_id = auth.uid() then k.pengaju_id else k.pemilik_id end as lawan_id,
  pf.nama as lawan_nama,
  lp.isi as pesan_terakhir,
  coalesce(lp.created_at, k.dijawab_at, k.created_at) as waktu_terakhir,
  coalesce(bc.belum_dibaca, 0) as belum_dibaca
from public.klaim k
left join public.profil_pelapor pf
  on pf.mahasiswa_id = case when k.pemilik_id = auth.uid() then k.pengaju_id else k.pemilik_id end
left join lateral (
  select p.isi, p.created_at
  from public.pesan p
  where p.klaim_id = k.id
  order by p.created_at desc
  limit 1
) lp on true
left join lateral (
  select count(*)::int as belum_dibaca
  from public.pesan p
  where p.klaim_id = k.id
    and p.dibaca = false
    and p.pengirim_id <> auth.uid()
) bc on true
where k.status = 'diterima';

revoke all on public.chat_percakapan from anon, authenticated;
grant select on public.chat_percakapan to authenticated;

-- 5. Realtime: pesan baru langsung muncul tanpa muat ulang
--    (tanpa ini chat tetap jalan, hanya terlambat beberapa detik karena polling)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pesan'
     )
  then
    alter publication supabase_realtime add table public.pesan;
  end if;
end $$;

notify pgrst, 'reload schema';

-- =====================================================================
-- BAGIAN 6 : BATAS WAKTU LAPORAN 5 HARI (penemu & pencari)
-- Laporan kadaluarsa 5 hari setelah dibuat, lalu dihapus otomatis tiap jam.
-- =====================================================================

-- expired_at selalu = created_at + 5 hari (tidak bisa diubah dari aplikasi)
create or replace function public.fn_set_expired_5_hari()
returns trigger as $$
begin
  new.created_at := coalesce(new.created_at, now());
  new.expired_at := new.created_at + interval '5 days';
  return new;
end;
$$ language plpgsql set search_path = public;

drop trigger if exists trg_expired_penemu on public.penemu;
create trigger trg_expired_penemu
before insert on public.penemu
for each row execute function public.fn_set_expired_5_hari();

drop trigger if exists trg_expired_pencari on public.pencari;
create trigger trg_expired_pencari
before insert on public.pencari
for each row execute function public.fn_set_expired_5_hari();

-- Samakan laporan lama dengan aturan 5 hari
update public.penemu  set expired_at = created_at + interval '5 days'
 where created_at is not null and expired_at is distinct from created_at + interval '5 days';
update public.pencari set expired_at = created_at + interval '5 days'
 where created_at is not null and expired_at is distinct from created_at + interval '5 days';

-- Peringatan 2 HARI sebelum kadaluarsa (menggantikan peringatan H-1 di atas).
-- Fungsi lama tidak diedit; versi ini menimpanya lewat create or replace.
-- Peringatan hanya dikirim sekali per laporan.
create or replace function public.proses_notifikasi_kadaluarsa()
returns void as $$
begin
  -- Peringatan 2 hari: laporan penemu
  insert into public.notifikasi (user_id, penemu_id, tipe_notifikasi, judul, pesan)
  select
    p.user_id, p.id,
    'penemu_peringatan_kadaluarsa',
    'Laporan Penemuan Akan Kadaluarsa',
    'Laporan penemuan "' || p.nama_barang || '" akan kadaluarsa dalam 2 hari (batas 5 hari sejak dibuat). Silakan buat laporan baru jika barang belum diambil.'
  from public.penemu p
  where p.status = 'tersedia'
    and p.expired_at > now()
    and p.expired_at <= (now() + interval '2 days')
    and not exists (
      select 1 from public.notifikasi n
      where n.penemu_id = p.id and n.tipe_notifikasi = 'penemu_peringatan_kadaluarsa'
    );

  -- Laporan penemu kadaluarsa: beri tahu, tutup chat, hapus
  insert into public.notifikasi (user_id, tipe_notifikasi, judul, pesan)
  select
    p.user_id,
    'penemu_dihapus_kadaluarsa',
    'Laporan Penemuan Dihapus (Kadaluarsa)',
    'Laporan penemuan "' || p.nama_barang || '" telah melewati batas 5 hari sejak dibuat dan dihapus dari sistem.'
  from public.penemu p
  where p.expired_at <= now();

  perform public.tutup_chat_laporan(x.id) from public.penemu x where x.expired_at <= now();
  delete from public.penemu where expired_at <= now();

  -- Peringatan 2 hari: laporan pencari
  insert into public.notifikasi (user_id, pencari_id, tipe_notifikasi, judul, pesan)
  select
    c.user_id, c.id,
    'pemilik_peringatan_kadaluarsa',
    'Laporan Pencarian Akan Kadaluarsa',
    'Laporan pencarian "' || c.nama_barang || '" akan kadaluarsa dalam 2 hari (batas 5 hari sejak dibuat). Silakan buat laporan baru jika barang belum ditemukan.'
  from public.pencari c
  where c.status = 'dicari'
    and c.expired_at > now()
    and c.expired_at <= (now() + interval '2 days')
    and not exists (
      select 1 from public.notifikasi n
      where n.pencari_id = c.id and n.tipe_notifikasi = 'pemilik_peringatan_kadaluarsa'
    );

  -- Laporan pencari kadaluarsa: beri tahu, tutup chat, hapus
  insert into public.notifikasi (user_id, tipe_notifikasi, judul, pesan)
  select
    c.user_id,
    'pemilik_dihapus_kadaluarsa',
    'Laporan Pencarian Dihapus (Kadaluarsa)',
    'Laporan pencarian "' || c.nama_barang || '" telah melewati batas 5 hari sejak dibuat dan dihapus dari sistem.'
  from public.pencari c
  where c.expired_at <= now();

  perform public.tutup_chat_laporan(x.id) from public.pencari x where x.expired_at <= now();
  delete from public.pencari where expired_at <= now();
end;
$$ language plpgsql security definer set search_path = public;

-- Hapus otomatis laporan kadaluarsa tiap jam (pg_cron)
revoke all on function public.proses_notifikasi_kadaluarsa() from public, anon, authenticated;

do $$
begin
  create extension if not exists pg_cron with schema pg_catalog;
  if exists (select 1 from cron.job where jobname = 'notif-kadaluarsa') then
    perform cron.unschedule('notif-kadaluarsa');
  end if;
  perform cron.schedule('notif-kadaluarsa', '0 * * * *',
                        'select public.proses_notifikasi_kadaluarsa()');
exception when others then
  raise notice 'pg_cron GAGAL: %. Aktifkan lewat Database > Extensions lalu jalankan ulang.', sqlerrm;
end $$;

notify pgrst, 'reload schema';
