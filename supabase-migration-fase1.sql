-- FINKA Dashboard — Fase 1 migratie
-- Voer uit in de Supabase SQL editor NA supabase-schema.sql.
-- Bevat: (1) reconciliatie van bestaande tabellen met wat live al stond maar
-- niet in supabase-schema.sql was vastgelegd, en (2) alle nieuwe Fase 1-tabellen.

-- =========================================================
-- 1. Reconciliatie bestaande tabellen (live schema had al kolommen
--    die niet in het oude supabase-schema.sql stonden; deze ALTERs
--    zijn idempotent en veilig om opnieuw te draaien)
-- =========================================================

ALTER TABLE finka_appliances ADD COLUMN IF NOT EXISTS price_history JSONB DEFAULT '[]'::jsonb;
ALTER TABLE finka_appliances ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

ALTER TABLE finka_appliances DROP CONSTRAINT IF EXISTS finka_appliances_type_check;
ALTER TABLE finka_appliances ADD CONSTRAINT finka_appliances_type_check
  CHECK (type IN ('kookplaat','oven','vaatwasser','afzuigkap','koelkast','koelvries','combi-oven','kokendwaterkraan','anders'));

ALTER TABLE finka_offers ADD COLUMN IF NOT EXISTS cover_images JSONB DEFAULT '[]'::jsonb;
ALTER TABLE finka_offers ADD COLUMN IF NOT EXISTS render_image_url TEXT;
ALTER TABLE finka_offers ADD COLUMN IF NOT EXISTS sfeerfoto_url TEXT;
ALTER TABLE finka_offers ADD COLUMN IF NOT EXISTS attachments JSONB DEFAULT '[]'::jsonb;

ALTER TABLE finka_customers ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

-- =========================================================
-- 2. Projecten (CRM-pijplijn los van de klantkaart zelf)
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_project_statuses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  color TEXT NOT NULL DEFAULT '#DDD8D2',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO finka_project_statuses (label, sort_order, color)
SELECT * FROM (VALUES
  ('Lead', 0, '#9CA3AF'),
  ('Offerte', 1, '#C9A96E'),
  ('Akkoord', 2, '#22C55E'),
  ('Gepland', 3, '#3B82F6'),
  ('In uitvoering', 4, '#F59E0B'),
  ('Opgeleverd', 5, '#6B7280')
) AS seed(label, sort_order, color)
WHERE NOT EXISTS (SELECT 1 FROM finka_project_statuses);

CREATE TABLE IF NOT EXISTS finka_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES finka_customers(id) ON DELETE CASCADE,
  reference_number TEXT UNIQUE,
  title TEXT NOT NULL,
  status_id UUID REFERENCES finka_project_statuses(id) ON DELETE SET NULL,
  archived_at TIMESTAMPTZ,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Format: FP-2026-0105 (4 cijfers, sluit aan op de foldernummering die al
-- buiten het dashboard in gebruik was — zie migratie die de seq ophoogt).
CREATE SEQUENCE IF NOT EXISTS finka_project_seq START 1;

CREATE OR REPLACE FUNCTION generate_project_reference()
RETURNS TRIGGER AS $$
BEGIN
  NEW.reference_number := 'FP-' || EXTRACT(YEAR FROM NOW()) || '-' || LPAD(nextval('finka_project_seq')::TEXT, 4, '0');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS set_project_reference ON finka_projects;
CREATE TRIGGER set_project_reference
  BEFORE INSERT ON finka_projects
  FOR EACH ROW
  WHEN (NEW.reference_number IS NULL)
  EXECUTE FUNCTION generate_project_reference();

-- =========================================================
-- 3. Nieuwe offertebouwer (los van de oude finka_offers-sfeerpresentatie)
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES finka_projects(id) ON DELETE CASCADE,
  version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'concept' CHECK (status IN ('concept','verstuurd','akkoord')),
  plattegrond_url TEXT,
  render_urls JSONB DEFAULT '[]'::jsonb,
  standaard_afbeeldingen JSONB DEFAULT '[]'::jsonb,
  subtotal NUMERIC(10,2) DEFAULT 0,
  subtotal_source TEXT NOT NULL DEFAULT 'auto' CHECK (subtotal_source IN ('in','auto','def')),
  korting_percentage NUMERIC(5,2) DEFAULT 0,
  korting_percentage_source TEXT NOT NULL DEFAULT 'def' CHECK (korting_percentage_source IN ('in','auto','def')),
  btw_percentage NUMERIC(5,2) DEFAULT 21,
  total_price NUMERIC(10,2) DEFAULT 0,
  total_price_source TEXT NOT NULL DEFAULT 'auto' CHECK (total_price_source IN ('in','auto','def')),
  archived_at TIMESTAMPTZ,
  created_by TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS finka_quote_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id UUID NOT NULL REFERENCES finka_quotes(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'product' CHECK (type IN ('apparaat','product','dienst','maatwerk')),
  appliance_id UUID REFERENCES finka_appliances(id) ON DELETE SET NULL,
  description TEXT NOT NULL,
  brand TEXT,
  model TEXT,
  quantity NUMERIC(10,2) NOT NULL DEFAULT 1,
  unit_price NUMERIC(10,2) NOT NULL DEFAULT 0,
  unit_price_source TEXT NOT NULL DEFAULT 'in' CHECK (unit_price_source IN ('in','auto','def')),
  line_total NUMERIC(10,2) NOT NULL DEFAULT 0,
  line_total_source TEXT NOT NULL DEFAULT 'auto' CHECK (line_total_source IN ('in','auto','def')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =========================================================
-- 4. Facturen (handmatig, MVP — klaar voor latere boekhoudkoppeling)
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES finka_projects(id) ON DELETE CASCADE,
  invoice_number TEXT,
  amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','betaald')),
  invoice_date DATE,
  notes TEXT,
  archived_at TIMESTAMPTZ,
  created_by TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =========================================================
-- 5. Klantportaal-moodboard (los van de offerte, zie plan)
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_moodboard_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES finka_projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS finka_moodboard_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES finka_moodboard_categories(id) ON DELETE CASCADE,
  image_url TEXT,
  name TEXT NOT NULL,
  price_indication TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS finka_moodboard_selections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES finka_moodboard_categories(id) ON DELETE CASCADE,
  chosen_option_id UUID REFERENCES finka_moodboard_options(id) ON DELETE SET NULL,
  customer_comment TEXT,
  approved_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =========================================================
-- 6. Klantportaal-toegang via token (geen klant-account/wachtwoord)
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_portal_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES finka_projects(id) ON DELETE CASCADE,
  token UUID NOT NULL DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS finka_portal_tokens_token_idx ON finka_portal_tokens(token) WHERE revoked_at IS NULL;

-- =========================================================
-- 7. Audit trail (generiek, hergebruikt door alle nieuwe modules)
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  table_name TEXT NOT NULL,
  record_id UUID NOT NULL,
  field_name TEXT,
  old_value TEXT,
  new_value TEXT,
  action TEXT NOT NULL CHECK (action IN ('create','update','archive')),
  changed_by TEXT,
  changed_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS finka_audit_log_record_idx ON finka_audit_log(table_name, record_id);

-- =========================================================
-- 8. Generieke import-route (Excel/CSV/Winner Flex/Compusoft)
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_import_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type TEXT NOT NULL DEFAULT 'excel' CHECK (source_type IN ('excel','winnerflex','compusoft')),
  original_filename TEXT,
  column_mapping JSONB DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','mapped','imported','failed')),
  created_by TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =========================================================
-- 9. RLS — zelfde patroon als bestaande tabellen (elke ingelogde
--    interne gebruiker heeft volledige toegang; rollen komen in Fase 2)
-- =========================================================

ALTER TABLE finka_project_statuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE finka_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE finka_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE finka_quote_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE finka_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE finka_moodboard_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE finka_moodboard_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE finka_moodboard_selections ENABLE ROW LEVEL SECURITY;
ALTER TABLE finka_portal_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE finka_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE finka_import_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users only" ON finka_project_statuses FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated users only" ON finka_projects FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated users only" ON finka_quotes FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated users only" ON finka_quote_items FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated users only" ON finka_invoices FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated users only" ON finka_moodboard_categories FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated users only" ON finka_moodboard_options FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated users only" ON finka_moodboard_selections FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated users only" ON finka_portal_tokens FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated users only" ON finka_audit_log FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated users only" ON finka_import_jobs FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Portaalroutes gebruiken de service-role client server-side (bypassed RLS,
-- token wordt in de route zelf gevalideerd) — geen aparte "anon"-policy nodig
-- voor finka_moodboard_*/finka_quotes/finka_projects zolang de klant nooit
-- rechtstreeks met de anon-key bij deze tabellen kan komen.

-- =========================================================
-- 10. Expliciete table-grants (nodig omdat nieuwe tabellen via de SQL editor
--    soms niet automatisch de default privileges van het project overerven)
-- =========================================================

GRANT ALL ON TABLE
  finka_project_statuses,
  finka_projects,
  finka_quotes,
  finka_quote_items,
  finka_invoices,
  finka_moodboard_categories,
  finka_moodboard_options,
  finka_moodboard_selections,
  finka_portal_tokens,
  finka_audit_log,
  finka_import_jobs
TO anon, authenticated, service_role;

GRANT USAGE, SELECT ON SEQUENCE finka_project_seq TO anon, authenticated, service_role;

-- =========================================================
-- 11. Storage-policy voor de 'offer-images' bucket (ontbrak kennelijk al
--    langer — treft zowel de oude conceptofferte als de nieuwe offertebouwer)
-- =========================================================

CREATE POLICY "Authenticated kunnen offer-images uploaden"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'offer-images');

CREATE POLICY "Authenticated kunnen offer-images bijwerken"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'offer-images');

CREATE POLICY "Authenticated kunnen offer-images verwijderen"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'offer-images');

-- =========================================================
-- 12. Winner Flex/Compusoft-uitdraai als bijlage + AI-samenvatting
--    van de belangrijkste keukenonderdelen op de offerte
-- =========================================================

ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS technical_attachments JSONB DEFAULT '[]'::jsonb;
ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS kitchen_summary JSONB DEFAULT '[]'::jsonb;
ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS kitchen_summary_source TEXT NOT NULL DEFAULT 'def' CHECK (kitchen_summary_source IN ('in','auto','def'));

-- =========================================================
-- 13. Strikte scheiding intern vs. klantversie op de offerte.
--    Interne regels/prijzen gaan NOOIT automatisch mee naar de klant —
--    alleen via een expliciete actie (zie include_in_customer_view) en
--    daarna losstaand bewerkbaar in customer_sections.
-- =========================================================

ALTER TABLE finka_quotes DROP COLUMN IF EXISTS kitchen_summary;
ALTER TABLE finka_quotes DROP COLUMN IF EXISTS kitchen_summary_source;

ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS customer_sections JSONB DEFAULT '[]'::jsonb;
ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS customer_intro_text TEXT;
ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS customer_closing_text TEXT;
ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS customer_price NUMERIC(10,2);
ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS customer_price_source TEXT NOT NULL DEFAULT 'def' CHECK (customer_price_source IN ('in','auto','def'));

ALTER TABLE finka_quote_items ADD COLUMN IF NOT EXISTS include_in_customer_view BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS customer_headline TEXT;

-- =========================================================
-- 14. Kostprijs-opbouw per categorie (Keukenkastjes/Apparatuur/Werkblad/
--    Accessoires/Inmeten/Opslag/Levering/Installatie/Service), gebaseerd
--    op het interne prijsindicatie-sjabloon. Keukenkastjes en Apparatuur
--    worden automatisch gevuld (Winner Flex-uitdraai resp. gekozen
--    apparatuur); de rest heeft Euroline-standaardtarieven als default,
--    alles blijft overschrijfbaar (IN/AUTO/DEF, zie cost_breakdown-items).
-- =========================================================

ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS cost_breakdown JSONB DEFAULT '[]'::jsonb;
ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS werkblad_attachments JSONB DEFAULT '[]'::jsonb;

ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS customer_subtitle TEXT;

ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS customer_document_label TEXT NOT NULL DEFAULT 'Prijsindicatie';

ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS customer_closing_quote TEXT;
ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS customer_disclaimer_text TEXT;

ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS customer_cost_lines JSONB DEFAULT '[]'::jsonb;

ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS connections_image_url TEXT;
ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS customer_connections_intro TEXT;
ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS customer_connections_disclaimer TEXT;
ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS customer_connections JSONB DEFAULT '[]'::jsonb;

ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS apparatuur_attachments JSONB DEFAULT '[]'::jsonb;

ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS cover_image_url TEXT;
ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS customer_closing_heading TEXT;

ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS euroline_inputs JSONB DEFAULT '{}'::jsonb;

-- =========================================================
-- 15. Euroline-tarieven — los instelbaar (i.p.v. hardcoded in de code),
--    zodat een tariefwijziging op één plek wordt doorgerekend in alle
--    offertes. Eén-rij-tabel: er bestaat altijd precies één actieve set.
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_euroline_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opslag_base NUMERIC NOT NULL DEFAULT 139.75,
  opslag_per_week_extra NUMERIC NOT NULL DEFAULT 23.75,
  levering_base NUMERIC NOT NULL DEFAULT 282.75,
  levering_groter_toeslag NUMERIC NOT NULL DEFAULT 124.75,
  levering_niet_begane_grond NUMERIC NOT NULL DEFAULT 120.25,
  levering_extra_lostijd_per_halfuur NUMERIC NOT NULL DEFAULT 64.50,
  levering_buiten_werkgebied NUMERIC NOT NULL DEFAULT 124.75,
  werkblad_multiplex NUMERIC NOT NULL DEFAULT 33.50,
  werkblad_composiet NUMERIC NOT NULL DEFAULT 77.50,
  installatie_per_m1 NUMERIC NOT NULL DEFAULT 207.50,
  installatie_buitengebied_per_m1 NUMERIC NOT NULL DEFAULT 250,
  service_tarief_per_uur NUMERIC NOT NULL DEFAULT 75,
  service_minimum NUMERIC NOT NULL DEFAULT 250,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO finka_euroline_rates (id)
SELECT gen_random_uuid()
WHERE NOT EXISTS (SELECT 1 FROM finka_euroline_rates);

ALTER TABLE finka_euroline_rates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_euroline_rates FOR ALL TO authenticated USING (true) WITH CHECK (true);

GRANT ALL ON TABLE finka_euroline_rates TO anon, authenticated, service_role;

-- =========================================================
-- 16. Werkblad-rekentool — richtprijzen voor eigen berekeningen (i.p.v.
--    wachten op een leveranciersofferte). Zelfde één-rij-patroon als
--    finka_euroline_rates: materialen/uitsparingen/diktetoeslag als JSONB
--    zodat de lijst vrij uitbreidbaar is, aanpasbaar via
--    Instellingen → Werkblad-prijzen. Voedt zowel de rekentool binnen een
--    offerte als de losstaande /gereedschap/werkblad-pagina.
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_werkblad_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  materials JSONB NOT NULL DEFAULT '[
    {"id": "composiet-cebin", "name": "Composiet – CEBIN (mat.+rand)", "price_per_m2": 320},
    {"id": "composiet-premium-cebin", "name": "Composiet Premium – CEBIN", "price_per_m2": 400},
    {"id": "composiet-pg4-gh", "name": "Composiet pg4 opgedikt – Werkbladen GH", "price_per_m2": 900},
    {"id": "keramiek-cebin", "name": "Keramiek – CEBIN", "price_per_m2": 480},
    {"id": "greengridz-cebin", "name": "Greengridz 25mm – CEBIN", "price_per_m2": 200},
    {"id": "quartzite-cebin", "name": "Quartzite 20mm – CEBIN", "price_per_m2": 700},
    {"id": "multiplex-cebin", "name": "Multiplex 38mm – CEBIN", "price_per_m2": 260},
    {"id": "rvs-20mm", "name": "RVS 20mm – RVSWerkblad", "price_per_m2": 600},
    {"id": "rvs-4mm", "name": "RVS 4mm massief – RVSWerkblad", "price_per_m2": 900},
    {"id": "unistone-luxstone", "name": "Composiet Unistone 2cm – Luxstone", "price_per_m2": 440},
    {"id": "dekton-luxstone", "name": "Dekton – Luxstone", "price_per_m2": 600},
    {"id": "kwartsiet-luxstone", "name": "Kwartsiet opgedikt 4cm – Luxstone", "price_per_m2": 850},
    {"id": "cosmostone-kemie", "name": "Composiet Cosmostone tg4 – KEMIE (netto)", "price_per_m2": 380},
    {"id": "dekton-kemie", "name": "Keramiek Dekton tg1 – KEMIE (netto)", "price_per_m2": 400},
    {"id": "ceramistone-kemie", "name": "Keramiek Ceramistone tg3 – KEMIE (netto)", "price_per_m2": 425},
    {"id": "corian-cebin", "name": "Corian / Solid surface – CEBIN", "price_per_m2": 1300}
  ]'::jsonb,
  cutouts JSONB NOT NULL DEFAULT '{"kookplaat": 120, "spoelbak": 260, "kraan": 32}'::jsonb,
  thicknesses JSONB NOT NULL DEFAULT '[
    {"mm": 4, "surcharge": 0}, {"mm": 12, "surcharge": 0}, {"mm": 20, "surcharge": 0},
    {"mm": 25, "surcharge": 0}, {"mm": 30, "surcharge": 0}, {"mm": 38, "surcharge": 0}
  ]'::jsonb,
  hoekverbinding NUMERIC NOT NULL DEFAULT 0,
  inmeten NUMERIC NOT NULL DEFAULT 0,
  montage NUMERIC NOT NULL DEFAULT 0,
  transport NUMERIC NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO finka_werkblad_rates (id)
SELECT gen_random_uuid()
WHERE NOT EXISTS (SELECT 1 FROM finka_werkblad_rates);

ALTER TABLE finka_werkblad_rates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_werkblad_rates FOR ALL TO authenticated USING (true) WITH CHECK (true);

GRANT ALL ON TABLE finka_werkblad_rates TO anon, authenticated, service_role;

-- Per-offerte bewaarde invoer voor de rekentool (delen + marge/btw-keuze),
-- zodat een concept-berekening niet verloren gaat bij het herladen van de offerte.
ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS werkblad_calc_inputs JSONB DEFAULT '{}'::jsonb;

-- =========================================================
-- 17. Planning — vaste mijlpalen per project (Meting, Bestelling,
--    Verwachte levering, Montage start, Oplevering). Voedt zowel de
--    Planning-tab op het project als de bedrijfsbrede tijdlijn op /planning.
--    Elk project krijgt automatisch dezelfde 5 (lege) mijlpalen, zodat de
--    tijdlijn overal dezelfde structuur heeft.
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_project_milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES finka_projects(id) ON DELETE CASCADE,
  milestone_key TEXT NOT NULL CHECK (milestone_key IN ('meting', 'bestelling', 'levering', 'montage_start', 'oplevering')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  date DATE,
  status TEXT NOT NULL DEFAULT 'gepland' CHECK (status IN ('nog_doen', 'gepland', 'bevestigd', 'klaar')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (project_id, milestone_key)
);

CREATE OR REPLACE FUNCTION create_default_milestones()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO finka_project_milestones (project_id, milestone_key, sort_order)
  VALUES
    (NEW.id, 'meting', 0),
    (NEW.id, 'bestelling', 1),
    (NEW.id, 'levering', 2),
    (NEW.id, 'montage_start', 3),
    (NEW.id, 'oplevering', 4);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS set_default_milestones ON finka_projects;
CREATE TRIGGER set_default_milestones
  AFTER INSERT ON finka_projects
  FOR EACH ROW EXECUTE FUNCTION create_default_milestones();

-- Backfill: bestaande projecten (aangemaakt vóór deze migratie) krijgen
-- alsnog de 5 mijlpalen.
INSERT INTO finka_project_milestones (project_id, milestone_key, sort_order)
SELECT p.id, m.key, m.sort_order
FROM finka_projects p
CROSS JOIN (VALUES ('meting',0), ('bestelling',1), ('levering',2), ('montage_start',3), ('oplevering',4)) AS m(key, sort_order)
WHERE NOT EXISTS (
  SELECT 1 FROM finka_project_milestones fm WHERE fm.project_id = p.id AND fm.milestone_key = m.key
);

ALTER TABLE finka_project_milestones ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_project_milestones FOR ALL TO authenticated USING (true) WITH CHECK (true);

GRANT ALL ON TABLE finka_project_milestones TO anon, authenticated, service_role;

-- =========================================================
-- 18. Planning — eigen items toevoegen naast de 5 vaste mijlpalen.
--    milestone_key krijgt een 6e toegestane waarde 'custom'; zo'n rij
--    heeft een eigen, vrij te typen label (kolom `label`). De unieke
--    combinatie geldt daarna alleen nog voor de vaste mijlpalen — een
--    project mag meerdere 'custom'-items hebben.
-- =========================================================

ALTER TABLE finka_project_milestones ADD COLUMN IF NOT EXISTS label TEXT;

ALTER TABLE finka_project_milestones DROP CONSTRAINT IF EXISTS finka_project_milestones_milestone_key_check;
ALTER TABLE finka_project_milestones ADD CONSTRAINT finka_project_milestones_milestone_key_check
  CHECK (milestone_key IN ('meting', 'bestelling', 'levering', 'montage_start', 'oplevering', 'custom'));

ALTER TABLE finka_project_milestones DROP CONSTRAINT IF EXISTS finka_project_milestones_project_id_milestone_key_key;
CREATE UNIQUE INDEX IF NOT EXISTS finka_project_milestones_fixed_unique
  ON finka_project_milestones (project_id, milestone_key)
  WHERE milestone_key <> 'custom';

-- =========================================================
-- 19. Planning — 3 extra vaste mijlpalen vóór de bestaande 5: Kennismaking,
--    Bespreken eerste offerte, Bespreken finale offerte. Sort_order van alle
--    vaste mijlpalen wordt herzet zodat de volgorde ook in al bestaande
--    projecten klopt.
-- =========================================================

ALTER TABLE finka_project_milestones DROP CONSTRAINT IF EXISTS finka_project_milestones_milestone_key_check;
ALTER TABLE finka_project_milestones ADD CONSTRAINT finka_project_milestones_milestone_key_check
  CHECK (milestone_key IN (
    'kennismaking', 'meting', 'bespreken_eerste_offerte', 'bespreken_finale_offerte',
    'bestelling', 'levering', 'montage_start', 'oplevering', 'custom'
  ));

UPDATE finka_project_milestones SET sort_order = 1 WHERE milestone_key = 'meting';
UPDATE finka_project_milestones SET sort_order = 4 WHERE milestone_key = 'bestelling';
UPDATE finka_project_milestones SET sort_order = 5 WHERE milestone_key = 'levering';
UPDATE finka_project_milestones SET sort_order = 6 WHERE milestone_key = 'montage_start';
UPDATE finka_project_milestones SET sort_order = 7 WHERE milestone_key = 'oplevering';

-- Nieuwe projecten krijgen voortaan meteen alle 8 vaste mijlpalen.
CREATE OR REPLACE FUNCTION create_default_milestones()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO finka_project_milestones (project_id, milestone_key, sort_order)
  VALUES
    (NEW.id, 'kennismaking', 0),
    (NEW.id, 'meting', 1),
    (NEW.id, 'bespreken_eerste_offerte', 2),
    (NEW.id, 'bespreken_finale_offerte', 3),
    (NEW.id, 'bestelling', 4),
    (NEW.id, 'levering', 5),
    (NEW.id, 'montage_start', 6),
    (NEW.id, 'oplevering', 7);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Backfill: bestaande projecten krijgen de 3 nieuwe mijlpalen erbij.
INSERT INTO finka_project_milestones (project_id, milestone_key, sort_order)
SELECT p.id, m.key, m.sort_order
FROM finka_projects p
CROSS JOIN (VALUES
  ('kennismaking', 0),
  ('bespreken_eerste_offerte', 2),
  ('bespreken_finale_offerte', 3)
) AS m(key, sort_order)
WHERE NOT EXISTS (
  SELECT 1 FROM finka_project_milestones fm WHERE fm.project_id = p.id AND fm.milestone_key = m.key
);

-- =========================================================
-- 20. Projectnotities — vrije aantekeningen per project, los van de
--    offerte/klantversie en los van de audit-historie. Nieuwste bovenaan.
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_project_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES finka_projects(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE finka_project_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_project_notes FOR ALL TO authenticated USING (true) WITH CHECK (true);

GRANT ALL ON TABLE finka_project_notes TO anon, authenticated, service_role;

-- =========================================================
-- 21. Apparatuur-bibliotheek uitgebreid met 'kraan' en 'spoelbak' — voedt
--    de nieuwe "Accessoires"-categorie in de klantversie van de offerte
--    (naast Kasten/Werkblad/Apparatuur/Overig).
-- =========================================================

ALTER TABLE finka_appliances DROP CONSTRAINT IF EXISTS finka_appliances_type_check;
ALTER TABLE finka_appliances ADD CONSTRAINT finka_appliances_type_check
  CHECK (type IN ('kookplaat','oven','vaatwasser','afzuigkap','koelkast','koelvries','combi-oven','kokendwaterkraan','kraan','spoelbak','anders'));

-- =========================================================
-- 22. Euroline-tarieven uitgebreid met verhuislift — optionele toeslag bij
--    levering (zelfde patroon als "niet begane grond").
-- =========================================================

ALTER TABLE finka_euroline_rates ADD COLUMN IF NOT EXISTS levering_verhuislift DECIMAL(10,2) NOT NULL DEFAULT 250;

-- =========================================================
-- 23. Per-pagina disclaimer-tekst in de klantversie — los instelbaar per
--    paginatype (voorpagina/toelichting/wat_zit_erin/kosten/ontwerp/vervolg/
--    afsluiting), naast de al bestaande losse velden voor de prijs- en
--    aansluitingenpagina.
-- =========================================================

ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS page_disclaimers JSONB DEFAULT '{}'::jsonb;

-- =========================================================
-- 24. Aansluitschema — checklistregels (leidingwerk/elektra) per project,
--    te overhandigen aan de installateur. Elk project start met een vaste
--    standaardlijst (zie DEFAULT_CONNECTION_ITEMS in src/lib/aansluitschema.ts,
--    die de rijen bij eerste bezoek van het tabblad client-side seedt — geen
--    DB-trigger nodig, in tegenstelling tot de mijlpalen, omdat staff de
--    seed-lijst incidenteel kan willen aanpassen zonder een migratie).
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_connection_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES finka_projects(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('water_afvoer', 'elektra', 'overig')),
  standard_key TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  omschrijving TEXT NOT NULL DEFAULT '',
  van_toepassing BOOLEAN NOT NULL DEFAULT false,
  aantal TEXT,
  hoogte_cm TEXT,
  positie_toelichting TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE finka_connection_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_connection_items FOR ALL TO authenticated USING (true) WITH CHECK (true);

GRANT ALL ON TABLE finka_connection_items TO anon, authenticated, service_role;

-- =========================================================
-- 25. Aansluitschema — documentmetadata, vrije tekstblokken en de visuele
--    vooraanzicht-tekening (kastenrij + aansluitpunten) als JSONB. Eén rij
--    per project (singleton), zelfde patroon als de JSONB-lijsten die de
--    offerte-module al gebruikt (Quote.technical_attachments e.d.) — cabinets
--    en pins horen altijd bij dit ene document en hebben geen losse query's
--    elders nodig.
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_connection_schema (
  project_id UUID PRIMARY KEY REFERENCES finka_projects(id) ON DELETE CASCADE,
  klant_referentie TEXT,
  adres TEXT,
  opsteller TEXT,
  behorend_bij_tekening TEXT,
  versie INTEGER NOT NULL DEFAULT 1,
  groepenverdeling_tekst TEXT,
  extra_secties JSONB NOT NULL DEFAULT '[]'::jsonb,
  let_op_notities TEXT,
  wand_hoogte_mm INTEGER NOT NULL DEFAULT 2700,
  plint_hoogte_mm INTEGER NOT NULL DEFAULT 150,
  cabinets JSONB NOT NULL DEFAULT '[]'::jsonb,
  pins JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE finka_connection_schema ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_connection_schema FOR ALL TO authenticated USING (true) WITH CHECK (true);

GRANT ALL ON TABLE finka_connection_schema TO anon, authenticated, service_role;

-- =========================================================
-- 26. Vooraanzicht-upload bij de offerte — los van de bestaande "Plattegrond"
--    (dat is een aanzicht van bovenaf en dus ongeschikt als bron voor het
--    aansluitschema, dat een vooraanzicht van de kastenwand met
--    kastbreedtes/artikelcodes nodig heeft om posities uit af te lezen).
-- =========================================================

ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS vooraanzicht_url TEXT;

-- =========================================================
-- 27. Meerdere vooraanzichten per offerte (bv. hoofdwand + kookeiland van 2
--    kanten) i.p.v. één losse vooraanzicht_url. En: het aansluitschema krijgt
--    meerdere "wanden" — elk met een eigen kastenrij + aansluitpunten,
--    gekoppeld aan één van deze vooraanzicht-afbeeldingen — i.p.v. één vaste
--    kastenrij per project.
-- =========================================================

ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS vooraanzicht_urls JSONB DEFAULT '[]'::jsonb;
UPDATE finka_quotes SET vooraanzicht_urls = jsonb_build_array(vooraanzicht_url)
  WHERE vooraanzicht_url IS NOT NULL AND (vooraanzicht_urls IS NULL OR vooraanzicht_urls = '[]'::jsonb);
ALTER TABLE finka_quotes DROP COLUMN IF EXISTS vooraanzicht_url;

ALTER TABLE finka_connection_schema ADD COLUMN IF NOT EXISTS wanden JSONB NOT NULL DEFAULT '[]'::jsonb;
UPDATE finka_connection_schema SET wanden = jsonb_build_array(jsonb_build_object(
    'id', gen_random_uuid(),
    'label', 'Hoofdwand',
    'bron_afbeelding_url', NULL,
    'wand_hoogte_mm', wand_hoogte_mm,
    'plint_hoogte_mm', plint_hoogte_mm,
    'cabinets', cabinets,
    'pins', pins
  ))
  WHERE wanden = '[]'::jsonb AND (jsonb_array_length(cabinets) > 0 OR jsonb_array_length(pins) > 0);
ALTER TABLE finka_connection_schema DROP COLUMN IF EXISTS wand_hoogte_mm;
ALTER TABLE finka_connection_schema DROP COLUMN IF EXISTS plint_hoogte_mm;
ALTER TABLE finka_connection_schema DROP COLUMN IF EXISTS cabinets;
ALTER TABLE finka_connection_schema DROP COLUMN IF EXISTS pins;

-- =========================================================
-- 28. Downloadgeschiedenis van de klant-offerte-PDF — elke keer dat iemand
--    op "Download PDF" klikt (src/app/api/offerte/[projectId]/pdf/route.ts)
--    komt hier een rij bij. snapshot bewaart zowel de klant-zichtbare velden
--    van dat moment (zelfde selectie als wat er daadwerkelijk op de PDF
--    staat) als de interne kostprijs-opbouw (cost_breakdown + de losse
--    regels uit finka_quote_items + de interne totalen), zodat een volgende
--    download daartegen kan diffen (zie src/lib/quote-download-diff.ts) —
--    changes bevat die leesbare diff al kant-en-klaar, zodat de UI niet
--    elke keer opnieuw hoeft te vergelijken.
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_quote_downloads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id UUID NOT NULL REFERENCES finka_quotes(id) ON DELETE CASCADE,
  downloaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  downloaded_by TEXT,
  snapshot JSONB NOT NULL,
  changes JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE INDEX IF NOT EXISTS finka_quote_downloads_quote_id_idx ON finka_quote_downloads (quote_id, downloaded_at DESC);

ALTER TABLE finka_quote_downloads ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_quote_downloads FOR ALL TO authenticated USING (true) WITH CHECK (true);

GRANT ALL ON TABLE finka_quote_downloads TO anon, authenticated, service_role;

-- =========================================================
-- 29. Planning — extra mijlpaal-status 'nog_doen' vóór 'gepland', voor items
--    die nog niet eens ingepland zijn (puur een to-do, nog geen datum/plan).
-- =========================================================

ALTER TABLE finka_project_milestones DROP CONSTRAINT IF EXISTS finka_project_milestones_status_check;
ALTER TABLE finka_project_milestones ADD CONSTRAINT finka_project_milestones_status_check
  CHECK (status IN ('nog_doen', 'gepland', 'bevestigd', 'klaar'));

-- =========================================================
-- 30. Planning — mijlpaal toewijzen aan Kieke of Merel, en status/notities
--    ook rechtstreeks bewerkbaar maken vanuit het bedrijfsbrede overzicht
--    (/planning), niet alleen via de Planning-tab van een los project.
-- =========================================================

ALTER TABLE finka_project_milestones ADD COLUMN IF NOT EXISTS assigned_to TEXT;
ALTER TABLE finka_project_milestones DROP CONSTRAINT IF EXISTS finka_project_milestones_assigned_to_check;
ALTER TABLE finka_project_milestones ADD CONSTRAINT finka_project_milestones_assigned_to_check
  CHECK (assigned_to IS NULL OR assigned_to IN ('Kieke', 'Merel', 'Leverancier'));

-- =========================================================
-- 31. Planning — algemene taken die aan geen enkel project hangen (bv.
--    interne to-do's). project_id mag nu NULL zijn; NULL = algemene taak.
--    Verschijnt in een eigen sectie op /planning, los van de projectenlijst.
-- =========================================================

ALTER TABLE finka_project_milestones ALTER COLUMN project_id DROP NOT NULL;

-- =========================================================
-- 32. Planning — extra mijlpaal-status 'bezig' ("Ermee bezig"), tussen
--    Bevestigd en Klaar.
-- =========================================================

ALTER TABLE finka_project_milestones DROP CONSTRAINT IF EXISTS finka_project_milestones_status_check;
ALTER TABLE finka_project_milestones ADD CONSTRAINT finka_project_milestones_status_check
  CHECK (status IN ('nog_doen', 'gepland', 'bevestigd', 'bezig', 'klaar'));

-- =========================================================
-- 33. Planning — extra toewijs-optie 'FINKA' (naast Kieke/Merel/Leverancier).
-- =========================================================

ALTER TABLE finka_project_milestones DROP CONSTRAINT IF EXISTS finka_project_milestones_assigned_to_check;
ALTER TABLE finka_project_milestones ADD CONSTRAINT finka_project_milestones_assigned_to_check
  CHECK (assigned_to IS NULL OR assigned_to IN ('Kieke', 'Merel', 'Leverancier', 'FINKA'));

-- =========================================================
-- 34. Apparatuur-type-constraint volledig gelijkgetrokken met ApplianceType
--    in de code — 'kokendwaterkraan' bleek live te ontbreken (ondanks dat
--    'ie in migratie #1 stond), en 'magnetron'/'vriezer'/'wijnklimaatkast'
--    waren nooit toegevoegd sinds ze in de app werden geïntroduceerd.
-- =========================================================

ALTER TABLE finka_appliances DROP CONSTRAINT IF EXISTS finka_appliances_type_check;
ALTER TABLE finka_appliances ADD CONSTRAINT finka_appliances_type_check
  CHECK (type IN (
    'kookplaat','oven','combi-oven','magnetron','vaatwasser','afzuigkap',
    'koelkast','koelvries','vriezer','wijnklimaatkast','kokendwaterkraan',
    'kraan','spoelbak','anders'
  ));

-- =========================================================
-- 35. Configurator-tabblad — per onderdeel (Kasten/Apparatuur/Werkblad/
--    Opslag-levering-montage) meerdere vergelijkbare "opties" kunnen
--    invullen, en die combineren tot één of meerdere "kostenoverzichten"
--    (elk: precies één gekozen optie per onderdeel). De section-constraint
--    bevat meteen alle 4 waarden, ook al krijgt in fase 1 alleen 'kasten'
--    een editor — voorkomt dat de constraint later los bijgewerkt moet
--    worden per fase.
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_configurator_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id UUID NOT NULL REFERENCES finka_quotes(id) ON DELETE CASCADE,
  section TEXT NOT NULL CHECK (section IN ('kasten', 'apparatuur', 'werkblad', 'opslag')),
  name TEXT NOT NULL DEFAULT 'Optie 1',
  sort_order INTEGER NOT NULL DEFAULT 0,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  cost_total NUMERIC(10,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_finka_configurator_options_quote ON finka_configurator_options(quote_id);

CREATE TABLE IF NOT EXISTS finka_configurator_scenarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id UUID NOT NULL REFERENCES finka_quotes(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Kostenoverzicht 1',
  sort_order INTEGER NOT NULL DEFAULT 0,
  kasten_option_id UUID REFERENCES finka_configurator_options(id) ON DELETE SET NULL,
  apparatuur_option_id UUID REFERENCES finka_configurator_options(id) ON DELETE SET NULL,
  werkblad_option_id UUID REFERENCES finka_configurator_options(id) ON DELETE SET NULL,
  opslag_option_id UUID REFERENCES finka_configurator_options(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_finka_configurator_scenarios_quote ON finka_configurator_scenarios(quote_id);

ALTER TABLE finka_configurator_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE finka_configurator_scenarios ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users only" ON finka_configurator_options FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated users only" ON finka_configurator_scenarios FOR ALL TO authenticated USING (true) WITH CHECK (true);

GRANT ALL ON TABLE finka_configurator_options TO anon, authenticated, service_role;
GRANT ALL ON TABLE finka_configurator_scenarios TO anon, authenticated, service_role;

-- =========================================================
-- 36. Checklist-tabblad — voortgangschecklist per project (verkoop t/m
--    afronding). Elk project krijgt automatisch de vaste standaardpunten
--    (zie de trigger hieronder), staff kan daarnaast losse eigen punten
--    toevoegen. item_key is bewust vrije tekst zonder CHECK-constraint
--    (zelfde aanpak als finka_connection_items.standard_key) — voorkomt dat
--    de constraint uit de pas loopt zodra er een standaardpunt bijkomt.
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_checklist_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES finka_projects(id) ON DELETE CASCADE,
  item_key TEXT,
  category TEXT NOT NULL,
  label TEXT,
  checked BOOLEAN NOT NULL DEFAULT false,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS finka_checklist_items_fixed_unique
  ON finka_checklist_items (project_id, item_key)
  WHERE item_key IS NOT NULL;

CREATE OR REPLACE FUNCTION create_default_checklist_items()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO finka_checklist_items (project_id, item_key, category, sort_order)
  VALUES
    (NEW.id, 'wensen_genoteerd', 'verkoop', 0),
    (NEW.id, 'eerste_offerte_verstuurd', 'verkoop', 1),
    (NEW.id, 'finale_offerte_akkoord', 'verkoop', 2),
    (NEW.id, 'aanbetaling_ontvangen', 'verkoop', 3),
    (NEW.id, 'keuken_ingemeten', 'ontwerp_meten', 4),
    (NEW.id, 'tekening_goedgekeurd', 'ontwerp_meten', 5),
    (NEW.id, 'apparatuur_gekozen', 'ontwerp_meten', 6),
    (NEW.id, 'werkblad_gekozen', 'ontwerp_meten', 7),
    (NEW.id, 'kasten_besteld', 'bestellen', 8),
    (NEW.id, 'apparatuur_besteld', 'bestellen', 9),
    (NEW.id, 'werkblad_besteld', 'bestellen', 10),
    (NEW.id, 'accessoires_besteld', 'bestellen', 11),
    (NEW.id, 'aansluitschema_gedeeld', 'bestellen', 12),
    (NEW.id, 'levering_ingepland', 'levering_montage', 13),
    (NEW.id, 'keuken_geleverd', 'levering_montage', 14),
    (NEW.id, 'montage_ingepland', 'levering_montage', 15),
    (NEW.id, 'montage_afgerond', 'levering_montage', 16),
    (NEW.id, 'eindcontrole', 'levering_montage', 17),
    (NEW.id, 'restbetaling_ontvangen', 'afronding', 18),
    (NEW.id, 'garantiepapieren', 'afronding', 19);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS set_default_checklist_items ON finka_projects;
CREATE TRIGGER set_default_checklist_items
  AFTER INSERT ON finka_projects
  FOR EACH ROW EXECUTE FUNCTION create_default_checklist_items();

-- Backfill: bestaande projecten (aangemaakt vóór deze migratie) krijgen
-- alsnog alle standaardpunten.
INSERT INTO finka_checklist_items (project_id, item_key, category, sort_order)
SELECT p.id, m.key, m.category, m.sort_order
FROM finka_projects p
CROSS JOIN (VALUES
  ('wensen_genoteerd', 'verkoop', 0),
  ('eerste_offerte_verstuurd', 'verkoop', 1),
  ('finale_offerte_akkoord', 'verkoop', 2),
  ('aanbetaling_ontvangen', 'verkoop', 3),
  ('keuken_ingemeten', 'ontwerp_meten', 4),
  ('tekening_goedgekeurd', 'ontwerp_meten', 5),
  ('apparatuur_gekozen', 'ontwerp_meten', 6),
  ('werkblad_gekozen', 'ontwerp_meten', 7),
  ('kasten_besteld', 'bestellen', 8),
  ('apparatuur_besteld', 'bestellen', 9),
  ('werkblad_besteld', 'bestellen', 10),
  ('accessoires_besteld', 'bestellen', 11),
  ('aansluitschema_gedeeld', 'bestellen', 12),
  ('levering_ingepland', 'levering_montage', 13),
  ('keuken_geleverd', 'levering_montage', 14),
  ('montage_ingepland', 'levering_montage', 15),
  ('montage_afgerond', 'levering_montage', 16),
  ('eindcontrole', 'levering_montage', 17),
  ('restbetaling_ontvangen', 'afronding', 18),
  ('garantiepapieren', 'afronding', 19)
) AS m(key, category, sort_order)
WHERE NOT EXISTS (
  SELECT 1 FROM finka_checklist_items ci WHERE ci.project_id = p.id AND ci.item_key = m.key
);

ALTER TABLE finka_checklist_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_checklist_items FOR ALL TO authenticated USING (true) WITH CHECK (true);

GRANT ALL ON TABLE finka_checklist_items TO anon, authenticated, service_role;

-- =========================================================
-- 37. Financieel-pagina — moment van accorderen bijhouden per offerte, zodat
--    omzet per maand/jaar te rapporteren is (zie /financieel). Wordt vanaf nu
--    automatisch gezet door QuoteEditor zodra de status voor het eerst op
--    'akkoord' komt te staan. Bestaande al-geaccordeerde offertes krijgen als
--    beste schatting hun updated_at-moment mee.
-- =========================================================

ALTER TABLE finka_quotes ADD COLUMN IF NOT EXISTS akkoord_at TIMESTAMPTZ;

UPDATE finka_quotes SET akkoord_at = updated_at
WHERE status = 'akkoord' AND akkoord_at IS NULL;

-- =========================================================
-- 38. Financieel-tabblad per project — begroot vs. werkelijk per kosten-
--    categorie (Kasten, Apparatuur, Werkblad, ...). begroot_bedrag wordt
--    automatisch vastgelegd (snapshot van cost_breakdown) zodra een offerte
--    voor het eerst op 'akkoord' komt te staan, zie QuoteEditor's
--    handleSave. category is bewust vrije tekst zonder CHECK-constraint
--    (zelfde aanpak als bij Checklist) i.p.v. gekoppeld aan CostCategoryKey.
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_project_financials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES finka_projects(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  begroot_bedrag NUMERIC(10,2) NOT NULL DEFAULT 0,
  werkelijk_bedrag NUMERIC(10,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (project_id, category)
);

ALTER TABLE finka_project_financials ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_project_financials FOR ALL TO authenticated USING (true) WITH CHECK (true);

GRANT ALL ON TABLE finka_project_financials TO anon, authenticated, service_role;

-- Backfill: offertes die al vóór deze migratie op 'akkoord' stonden, halen
-- de "eerste keer akkoord"-snapshot in de app nooit (die triggert alleen op
-- de overgang náár 'akkoord'). Vult 'm hier één keer met de huidige
-- cost_breakdown-inhoud van die offertes.
INSERT INTO finka_project_financials (project_id, category, begroot_bedrag)
SELECT q.project_id, row->>'key', COALESCE((row->>'werkelijke_kosten')::numeric, 0)
FROM finka_quotes q
CROSS JOIN LATERAL jsonb_array_elements(q.cost_breakdown) AS row
WHERE q.status = 'akkoord' AND q.archived_at IS NULL
ON CONFLICT (project_id, category) DO NOTHING;

-- =========================================================
-- 39. Financieel-tabblad — ook de marge% van het moment van accorderen
--    vastleggen, niet alleen het kostenbedrag. Samen bepalen ze de vaste
--    "prijs klant" per categorie (begroot_bedrag * (1 + marge_percentage/100)),
--    waarmee de werkelijke bruto marge (prijs klant - werkelijke kosten)
--    te berekenen is zodra staff de werkelijke kosten invult.
-- =========================================================

ALTER TABLE finka_project_financials ADD COLUMN IF NOT EXISTS marge_percentage NUMERIC(6,2) NOT NULL DEFAULT 0;

UPDATE finka_project_financials pf
SET marge_percentage = sub.marge_percentage
FROM (
  SELECT q.project_id, row->>'key' AS category, COALESCE((row->>'marge_percentage')::numeric, 0) AS marge_percentage
  FROM finka_quotes q
  CROSS JOIN LATERAL jsonb_array_elements(q.cost_breakdown) AS row
  WHERE q.status = 'akkoord' AND q.archived_at IS NULL
) sub
WHERE pf.project_id = sub.project_id AND pf.category = sub.category;

-- =========================================================
-- 40. Financieel-tabblad — werkelijke kosten staan standaard al gelijk aan
--    begroot (staff hoeft dus niet blind te typen, alleen te corrigeren),
--    en een "betaald"-vinkje geeft aan of dat bedrag écht bevestigd is —
--    pas dan telt het mee als werkelijke kosten in de marge-berekening
--    i.p.v. als nog-onbevestigde standaardwaarde.
-- =========================================================

ALTER TABLE finka_project_financials ADD COLUMN IF NOT EXISTS betaald BOOLEAN NOT NULL DEFAULT false;

UPDATE finka_project_financials SET werkelijk_bedrag = begroot_bedrag WHERE werkelijk_bedrag IS NULL;

-- =========================================================
-- 41. Winst- en verliesrekening (/financieel) — bedrijfskosten die niet aan
--    één project hangen (huur, personeel, ...), en één instellingenrij met
--    het belastingpercentage om door te rekenen naar nettowinst.
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_operating_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_date DATE NOT NULL,
  category TEXT NOT NULL,
  label TEXT,
  bedrag NUMERIC(10,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE finka_operating_expenses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_operating_expenses FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT ALL ON TABLE finka_operating_expenses TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS finka_financial_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  belasting_percentage NUMERIC(5,2) NOT NULL DEFAULT 21,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Precies één instellingenrij (singleton).
INSERT INTO finka_financial_settings (belasting_percentage)
SELECT 21
WHERE NOT EXISTS (SELECT 1 FROM finka_financial_settings);

ALTER TABLE finka_financial_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_financial_settings FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT ALL ON TABLE finka_financial_settings TO anon, authenticated, service_role;

-- =========================================================
-- 42. Bedrijfskosten — voorgeschoten kosten bijhouden: wie het betaald
--    heeft, of het al in Moneybird staat, en of het verrekend is met
--    diegene. Zelfde mensen-lijst als Planning (Kieke/Merel/Leverancier/
--    FINKA), geen nieuwe CHECK-constraint nodig.
-- =========================================================

ALTER TABLE finka_operating_expenses ADD COLUMN IF NOT EXISTS betaald_door TEXT;
ALTER TABLE finka_operating_expenses ADD COLUMN IF NOT EXISTS ingeboekt_moneybird BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE finka_operating_expenses ADD COLUMN IF NOT EXISTS verrekend BOOLEAN NOT NULL DEFAULT false;

-- =========================================================
-- 43. Kosten-pagina — losse tabel voor vaste activa (laptops, inventaris,
--    ...), naast de bedrijfskosten-tabel. Zelfde velden als
--    finka_operating_expenses, maar bewust gescheiden: activa horen niet
--    als kosten in de winst-en-verliesrekening (die telt alleen
--    finka_operating_expenses mee).
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_date DATE NOT NULL,
  category TEXT NOT NULL,
  label TEXT,
  bedrag NUMERIC(10,2) NOT NULL DEFAULT 0,
  betaald_door TEXT,
  ingeboekt_moneybird BOOLEAN NOT NULL DEFAULT false,
  verrekend BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE finka_assets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_assets FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT ALL ON TABLE finka_assets TO anon, authenticated, service_role;

-- =========================================================
-- 44. Checklist-instellingen (/instellingen/checklist) — het standaard-
--    lijstje is niet langer hardcoded in een trigger, maar aanpasbare data.
--    Nieuwe projecten krijgen niet langer automatisch een checklist: die
--    wordt bewust aangemaakt via een knop op het Checklist-tabblad, die op
--    dat moment een kopie maakt van deze instellingen. Latere wijzigingen
--    aan de instellingen werken dus niet met terugwerkende kracht door op
--    al aangemaakte project-checklists.
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_checklist_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category TEXT NOT NULL,
  label TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE finka_checklist_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_checklist_templates FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT ALL ON TABLE finka_checklist_templates TO anon, authenticated, service_role;

-- Eenmalig gevuld met de huidige standaardlijst als startpunt, zodat
-- bestaand gedrag behouden blijft totdat staff het aanpast.
INSERT INTO finka_checklist_templates (category, label, sort_order)
SELECT * FROM (VALUES
  ('verkoop', 'Wensen en eisen genoteerd', 0),
  ('verkoop', 'Eerste offerte verstuurd', 1),
  ('verkoop', 'Finale offerte akkoord', 2),
  ('verkoop', 'Aanbetaling ontvangen', 3),
  ('ontwerp_meten', 'Keuken ingemeten', 4),
  ('ontwerp_meten', 'Tekening/ontwerp goedgekeurd door klant', 5),
  ('ontwerp_meten', 'Apparatuur definitief gekozen', 6),
  ('ontwerp_meten', 'Werkblad definitief gekozen', 7),
  ('bestellen', 'Kasten besteld', 8),
  ('bestellen', 'Apparatuur besteld', 9),
  ('bestellen', 'Werkblad besteld', 10),
  ('bestellen', 'Accessoires besteld', 11),
  ('bestellen', 'Aansluitschema gedeeld met klant/installateur', 12),
  ('levering_montage', 'Levering ingepland', 13),
  ('levering_montage', 'Keuken geleverd (zonder schade)', 14),
  ('levering_montage', 'Montage ingepland', 15),
  ('levering_montage', 'Montage afgerond', 16),
  ('levering_montage', 'Eindcontrole met klant', 17),
  ('afronding', 'Restbetaling ontvangen', 18),
  ('afronding', 'Garantiepapieren overhandigd', 19)
) AS defaults(category, label, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM finka_checklist_templates);

-- Nieuwe projecten krijgen niet langer automatisch een checklist — die
-- ontstaat nu bewust via de "Checklist aanmaken"-knop op het tabblad.
DROP TRIGGER IF EXISTS set_default_checklist_items ON finka_projects;
DROP FUNCTION IF EXISTS create_default_checklist_items();

-- =========================================================
-- 45. Checklist-instellingen — ook de kopjes (categorieën) zelf aanpasbaar
--    maken (hernoemen/toevoegen/verwijderen), niet alleen de items erbinnen.
--    finka_checklist_templates verwijst voortaan naar een categorie via
--    category_id i.p.v. losse tekst, zodat een naamswijziging overal in
--    één keer doorwerkt. Per-project finka_checklist_items blijft ongemoeid:
--    category is daar bewust nog steeds losse tekst — een kopie/snapshot
--    van het label op het moment van "Checklist aanmaken", zodat een
--    kopje hernoemen/verwijderen geen al aangemaakte project-checklists
--    raakt.
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_checklist_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE finka_checklist_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_checklist_categories FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT ALL ON TABLE finka_checklist_categories TO anon, authenticated, service_role;

INSERT INTO finka_checklist_categories (label, sort_order)
SELECT * FROM (VALUES
  ('Verkoop', 0),
  ('Ontwerp & meten', 1),
  ('Bestellen', 2),
  ('Levering & montage', 3),
  ('Afronding', 4)
) AS defaults(label, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM finka_checklist_categories);

ALTER TABLE finka_checklist_templates ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES finka_checklist_categories(id) ON DELETE CASCADE;

UPDATE finka_checklist_templates t
SET category_id = c.id
FROM finka_checklist_categories c
WHERE t.category_id IS NULL
  AND c.label = CASE t.category
    WHEN 'verkoop' THEN 'Verkoop'
    WHEN 'ontwerp_meten' THEN 'Ontwerp & meten'
    WHEN 'bestellen' THEN 'Bestellen'
    WHEN 'levering_montage' THEN 'Levering & montage'
    WHEN 'afronding' THEN 'Afronding'
    ELSE t.category
  END;

ALTER TABLE finka_checklist_templates ALTER COLUMN category_id SET NOT NULL;
ALTER TABLE finka_checklist_templates DROP COLUMN category;

-- =========================================================
-- 46. Klantportaal — fundament (login, alleen-lezen planning + status).
--    Klant-accounts leven in dezelfde Supabase Auth-pool als staff, maar
--    het klantportaal praat nooit rechtstreeks (met de open "authenticated"
--    RLS die dit hele project gebruikt) met de tabellen — elke
--    portaalpagina/actie loopt server-side via de service-role client en
--    controleert zelf of het opgevraagde project bij de ingelogde klant
--    hoort (zelfde aanpak als de bestaande finka_portal_tokens-routes:
--    "token wordt in de route zelf gevalideerd", nu met een sessie i.p.v.
--    een token). finka_staff_users is de expliciete allowlist voor het
--    interne dashboard — zonder deze tabel zou een ingelogde klant zomaar
--    bij /klanten, /financieel etc. kunnen komen, want de RLS-policies in
--    dit hele project staan overal open voor "authenticated".
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_staff_users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE finka_staff_users ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_staff_users FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT ALL ON TABLE finka_staff_users TO anon, authenticated, service_role;

-- Backfill: alle bestaande auth-accounts zijn op dit moment staff (er
-- bestaan nog geen klant-accounts). Nieuwe accounts na deze migratie
-- (klant-uitnodigingen) komen hier NIET automatisch bij te staan.
INSERT INTO finka_staff_users (id, email)
SELECT id, email FROM auth.users
WHERE NOT EXISTS (SELECT 1 FROM finka_staff_users s WHERE s.id = auth.users.id);

ALTER TABLE finka_customers ADD COLUMN IF NOT EXISTS auth_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS finka_customers_auth_user_id_idx ON finka_customers(auth_user_id) WHERE auth_user_id IS NOT NULL;

-- =========================================================
-- 47. Klantportaal — per checklist-item aan/uit kunnen zetten of het
--    zichtbaar is voor de klant (bv. interne stappen als "Kasten betaald"
--    hoeven klanten niet te zien). Staat op de sjabloon (het standaard-
--    lijstje uit /instellingen/checklist, als startwaarde voor nieuwe
--    project-checklists) én los per project-item (voor uitzonderingen),
--    zelfde snapshot-principe als label/category.
-- =========================================================

ALTER TABLE finka_checklist_templates ADD COLUMN IF NOT EXISTS visible_to_customer BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE finka_checklist_items ADD COLUMN IF NOT EXISTS visible_to_customer BOOLEAN NOT NULL DEFAULT true;

-- =========================================================
-- 48. Klantportaal — omgekeerde standaard: nieuwe checklist-items staan nu
--    standaard verborgen voor de klant (opt-in per item via de oog-knop),
--    i.p.v. standaard zichtbaar (opt-out). Bestaande items worden hierop
--    ook teruggezet, zodat staff bewust per item aanzet wat een klant mag
--    zien i.p.v. dat er per ongeluk al iets zichtbaar staat.
-- =========================================================

ALTER TABLE finka_checklist_templates ALTER COLUMN visible_to_customer SET DEFAULT false;
ALTER TABLE finka_checklist_items ALTER COLUMN visible_to_customer SET DEFAULT false;

UPDATE finka_checklist_templates SET visible_to_customer = false;
UPDATE finka_checklist_items SET visible_to_customer = false;

-- =========================================================
-- 49. Klantportaal — vragenlijst. Anders dan de checklist is dit bewust
--    GEEN snapshot-per-project: finka_questionnaire_responses verwijst
--    rechtstreeks naar het sjabloon-item (question_id), zodat een nieuwe
--    vraag die staff later toevoegt meteen voor alle projecten verschijnt —
--    logisch voor een intakeformulier (je wil alsnog een antwoord), anders
--    dan de checklist (die juist een vaste momentopname van toen moet
--    blijven). Antwoorden komen alleen via een API-route binnen
--    (/api/portaal/antwoord) die valideert dat het project bij de
--    ingelogde klant hoort — nooit rechtstreeks vanuit de klant-browser.
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_questionnaire_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'tekst' CHECK (type IN ('tekst','lange_tekst')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE finka_questionnaire_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_questionnaire_templates FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT ALL ON TABLE finka_questionnaire_templates TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS finka_questionnaire_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES finka_projects(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES finka_questionnaire_templates(id) ON DELETE CASCADE,
  answer TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(project_id, question_id)
);

ALTER TABLE finka_questionnaire_responses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_questionnaire_responses FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT ALL ON TABLE finka_questionnaire_responses TO anon, authenticated, service_role;

-- =========================================================
-- 50. Vragenlijst — multi-select vraagtype (met eigen, per vraag instelbare
--    opties) + kopjes (categorieën, zelfde patroon als de checklist) om de
--    langere vragenlijst overzichtelijk te houden. finka_questionnaire_
--    responses.answer blijft bewust TEXT: bij multi_select staat daar een
--    JSON-array (bv. '["Oven","Vriezer"]') in, zodat er geen aparte kolom
--    per vraagtype nodig is. Meteen ook de eerste echte inhoud (aangeleverd
--    door de gebruiker) i.p.v. het testvraagje van hiervoor.
-- =========================================================

DELETE FROM finka_questionnaire_templates WHERE question = 'test vraag lavala';

ALTER TABLE finka_questionnaire_templates DROP CONSTRAINT IF EXISTS finka_questionnaire_templates_type_check;
ALTER TABLE finka_questionnaire_templates ADD CONSTRAINT finka_questionnaire_templates_type_check CHECK (type IN ('tekst','lange_tekst','multi_select'));
ALTER TABLE finka_questionnaire_templates ADD COLUMN IF NOT EXISTS options JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS finka_questionnaire_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE finka_questionnaire_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_questionnaire_categories FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT ALL ON TABLE finka_questionnaire_categories TO anon, authenticated, service_role;

ALTER TABLE finka_questionnaire_templates ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES finka_questionnaire_categories(id) ON DELETE CASCADE;

INSERT INTO finka_questionnaire_categories (label, sort_order) VALUES
  ('Afmetingen van de ruimte', 0),
  ('Positie van aansluitingen', 1),
  ('Wensen en voorkeuren', 2),
  ('Indeling en functionaliteit', 3),
  ('Budget', 4),
  ('Eventuele extra''s', 5),
  ('Inspiratievoorbeelden', 6),
  ('Praktische informatie', 7),
  ('Overige opmerkingen', 8);

INSERT INTO finka_questionnaire_templates (category_id, question, type, options, sort_order)
SELECT c.id, q.question, q.type, to_jsonb(q.options), q.sort_order
FROM (VALUES
  ('Afmetingen van de ruimte', 'Plattegrond met exacte maten van de keuken (lengte, breedte, hoogte)', 'lange_tekst', ARRAY[]::text[], 0),
  ('Afmetingen van de ruimte', 'Locatie en afmetingen van ramen, deuren, en eventuele schuine wanden of plafonds', 'lange_tekst', ARRAY[]::text[], 1),
  ('Afmetingen van de ruimte', 'Hoogte van het plafond en eventuele balken of obstakels', 'lange_tekst', ARRAY[]::text[], 2),

  ('Positie van aansluitingen', 'Locatie van water- en afvoeraansluitingen', 'lange_tekst', ARRAY[]::text[], 0),
  ('Positie van aansluitingen', 'Plaats van stopcontacten en elektriciteitspunten', 'lange_tekst', ARRAY[]::text[], 1),
  ('Positie van aansluitingen', 'Eventuele ventilatie- of afzuigkanalen', 'lange_tekst', ARRAY[]::text[], 2),

  ('Wensen en voorkeuren', 'Gewenste stijl', 'lange_tekst', ARRAY[]::text[], 0),
  ('Wensen en voorkeuren', 'Kleurvoorkeuren voor kasten, werkblad en achterwand', 'lange_tekst', ARRAY[]::text[], 1),
  ('Wensen en voorkeuren', 'Greeploos of handgrepen?', 'multi_select', ARRAY['Greeploos','Handgrepen'], 2),
  ('Wensen en voorkeuren', 'Type werkblad', 'multi_select', ARRAY['Composiet','Natuursteen','Keramiek','RVS','Anders'], 3),
  ('Wensen en voorkeuren', 'Werkblad: meeleveren of zelf regelen?', 'multi_select', ARRAY['Meeleveren','Zelf regelen'], 4),
  ('Wensen en voorkeuren', 'Welke apparatuur wil je? (meerdere mogelijk)', 'multi_select', ARRAY[
    'Oven','Magnetron','Combi magnetron','Combi oven','Stoomoven',
    'Koelkast','Vriezer','Koel/vriescombinatie','Inductie kookplaat',
    'Kookplaat met geïntegreerde afzuiging','Afzuigkap','Quooker',
    'Wijnklimaatkast','Bordenwarmer','Anders, namelijk...'
  ], 5),
  ('Wensen en voorkeuren', 'Apparatuur: meeleveren of zelf regelen?', 'multi_select', ARRAY['Meeleveren','Zelf regelen'], 6),

  ('Indeling en functionaliteit', 'Specifieke behoeften zoals extra opbergruimte, apothekerskast, verhoogde werkhoogte of een bar', 'lange_tekst', ARRAY[]::text[], 0),

  ('Budget', 'Indicatie van het beschikbare budget voor de keuken (incl. of excl. apparatuur en blad)', 'lange_tekst', ARRAY[]::text[], 0),

  ('Eventuele extra''s', 'Speciale wensen zoals ingebouwde verlichting, specifieke handgreepjes', 'lange_tekst', ARRAY[]::text[], 0),
  ('Eventuele extra''s', 'Eventuele beperkingen, zoals draagkracht van de vloer voor een zwaar werkblad', 'lange_tekst', ARRAY[]::text[], 1),

  ('Inspiratievoorbeelden', 'Foto''s, moodboards of Pinterest-borden (upload of link)', 'lange_tekst', ARRAY[]::text[], 0),

  ('Praktische informatie', 'Tijdlijn: wanneer moet de keuken geplaatst worden?', 'tekst', ARRAY[]::text[], 0),
  ('Praktische informatie', 'Adres van de locatie en eventuele bijzonderheden (bijv. appartement zonder lift)', 'lange_tekst', ARRAY[]::text[], 1),
  ('Praktische informatie', 'Toegang tot de woning (smalle deuren, trappen, etc.)', 'lange_tekst', ARRAY[]::text[], 2),

  ('Overige opmerkingen', 'Overige opmerkingen', 'lange_tekst', ARRAY[]::text[], 0)
) AS q(category_label, question, type, options, sort_order)
JOIN finka_questionnaire_categories c ON c.label = q.category_label;

ALTER TABLE finka_questionnaire_templates ALTER COLUMN category_id SET NOT NULL;

-- =========================================================
-- 51. Vragenlijst — vraagtype "Bestand" (jpg/png/pdf), voor bv. plattegrond-
--    of inspiratiefoto's. Eigen storage-bucket (publiek, want er zit geen
--    concurrentiegevoelige data in — alleen door de klant zelf aangeleverde
--    foto's/pdf's van hun eigen keuken). Net als bij multi_select staat het
--    antwoord als JSON in finka_questionnaire_responses.answer (een array
--    van {url, name}) — geen aparte tabel/kolom nodig. Upload gaat altijd
--    via /api/portaal/upload (service-role, valideert projecteigendom) —
--    nooit rechtstreeks vanuit de klant-browser naar Storage.
-- =========================================================

INSERT INTO storage.buckets (id, name, public)
VALUES ('klant-uploads', 'klant-uploads', true)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE finka_questionnaire_templates DROP CONSTRAINT IF EXISTS finka_questionnaire_templates_type_check;
ALTER TABLE finka_questionnaire_templates ADD CONSTRAINT finka_questionnaire_templates_type_check CHECK (type IN ('tekst','lange_tekst','multi_select','bestand'));

-- De twee vragen die in het aangeleverde document al om een upload vroegen,
-- meteen op het nieuwe type gezet.
UPDATE finka_questionnaire_templates
SET type = 'bestand'
WHERE question = 'Plattegrond met exacte maten van de keuken (lengte, breedte, hoogte)';

UPDATE finka_questionnaire_templates
SET type = 'bestand', question = 'Foto''s, moodboards of Pinterest-borden (upload)'
WHERE question = 'Foto''s, moodboards of Pinterest-borden (upload of link)';

-- =========================================================
-- 52. Vragenlijst — per project een vraag kunnen verbergen voor de klant.
--    Anders dan bij de checklist bestaat er geen per-project kopie van een
--    vraag (finka_questionnaire_templates is bewust live/gedeeld, zie
--    migratie-sectie 49) — dus "verborgen" hoort hier op de al bestaande
--    project+vraag-koppeling: finka_questionnaire_responses. Staff kan een
--    vraag verbergen nog vóórdat de klant 'm heeft beantwoord; de rij wordt
--    dan aangemaakt met answer = NULL en hidden = true.
-- =========================================================

ALTER TABLE finka_questionnaire_responses ADD COLUMN IF NOT EXISTS hidden BOOLEAN NOT NULL DEFAULT false;

-- =========================================================
-- 53. Vragenlijst — "Anders, namelijk..." (met een los invulveld zodra
--    gekozen) is voortaan een ingebakken optie bij élke multi_select-vraag
--    (zie MULTI_SELECT_OTHER_OPTION in src/lib/questionnaire.ts), niet iets
--    dat losstaand in q.options hoeft te staan. Bestaande vragen die 'm al
--    letterlijk als optie hadden staan ("Anders"/"Anders, namelijk...")
--    worden hier opgeschoond, anders zou hij dubbel verschijnen.
-- =========================================================

UPDATE finka_questionnaire_templates
SET options = COALESCE(
  (SELECT jsonb_agg(opt) FROM jsonb_array_elements_text(options) AS opt WHERE opt NOT IN ('Anders', 'Anders, namelijk...')),
  '[]'::jsonb
)
WHERE type = 'multi_select';

-- =========================================================
-- 54. "Documenten"-tabblad — elke gedownloade offerte-PDF wordt nu ook zelf
--    bewaard (naast de snapshot/diff die er al lag, zie sectie 28), zodat
--    'm terug te vinden is op het project via het Documenten-tabblad, met de
--    datum waarop 'm gedownload/toegevoegd is. Eigen storage-bucket, publiek
--    (zelfde afweging als klant-uploads/offer-images: geen concurrentie-
--    gevoelige data, obscuur pad via random UUID). Upload gebeurt server-side
--    in /api/offerte/[projectId]/pdf/route.ts, altijd door een ingelogde
--    staff-gebruiker — vandaar dezelfde policy-vorm als offer-images
--    (sectie 11): alleen authenticated mag schrijven, lezen kan iedereen via
--    de publieke bucket-URL.
-- =========================================================

ALTER TABLE finka_quote_downloads ADD COLUMN IF NOT EXISTS pdf_url TEXT;

INSERT INTO storage.buckets (id, name, public)
VALUES ('offerte-pdfs', 'offerte-pdfs', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Authenticated kunnen offerte-pdfs uploaden"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'offerte-pdfs');

CREATE POLICY "Authenticated kunnen offerte-pdfs bijwerken"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'offerte-pdfs');

CREATE POLICY "Authenticated kunnen offerte-pdfs verwijderen"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'offerte-pdfs');

-- =========================================================
-- 55. Leesbare bestandsnaam per download: "Titel - Klantnaam - Datum - vN"
--    (Titel = customer_document_label, bv. "Prijsindicatie"/"Offerte"; vN =
--    hoeveelste download van déze offerte op déze kalenderdag). Opgebouwd en
--    weggeschreven op het moment van downloaden (zie buildQuoteFilename in
--    /api/offerte/[projectId]/pdf/route.ts), zodat 'm ongewijzigd blijft ook
--    als het documentlabel later verandert — en gebruikt voor zowel de
--    daadwerkelijke download (Content-Disposition) als de weergave in het
--    Documenten-tabblad.
-- =========================================================

ALTER TABLE finka_quote_downloads ADD COLUMN IF NOT EXISTS filename TEXT;

-- =========================================================
-- 56. Documenten in het klantenportaal — staff kan per gedownloade offerte
--    kiezen of die ook in het portaal te zien is (zelfde oog-knop-patroon
--    als bij Checklist-items en Vragenlijst-vragen). Standaard verborgen:
--    een download is in eerste instantie een intern werkexemplaar, pas
--    expliciet aanzetten maakt 'm klant-zichtbaar.
-- =========================================================

ALTER TABLE finka_quote_downloads ADD COLUMN IF NOT EXISTS visible_to_customer BOOLEAN NOT NULL DEFAULT false;

-- =========================================================
-- 57. Checklist — datum bijhouden waarop een punt is afgevinkt, zichtbaar
--    zowel intern (project-tabblad) als in het klantportaal. Wordt gezet
--    zodra checked op true gaat, en weer op NULL gezet zodra iemand het
--    vinkje uitzet (geen geschiedenis van eerdere keren, gewoon de laatste
--    afvink-datum).
-- =========================================================

ALTER TABLE finka_checklist_items ADD COLUMN IF NOT EXISTS checked_at TIMESTAMPTZ;

-- =========================================================
-- 58. Klant-akkoord op een document — staff kan per gedownloade offerte
--    aangeven dat de klant 'm officieel moet accorderen (bv. de offerte-PDF
--    zelf), naast het oog-knopje dat alleen zichtbaarheid regelt. De klant
--    accordeert in het portaal via /api/portaal/documenten/akkoord, die dan
--    approved_at/approved_by hier vastlegt. Diezelfde route zet — als het om
--    de nog actieve (niet-gearchiveerde) offerte van het project gaat — ook
--    de offerte zelf op status 'akkoord' (akkoord_at), zodat het meteen
--    meetelt in de omzet-rapportage (/financieel), net als wanneer staff dat
--    handmatig in de Offerte-tab zou zetten.
-- =========================================================

ALTER TABLE finka_quote_downloads ADD COLUMN IF NOT EXISTS approval_required BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE finka_quote_downloads ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE finka_quote_downloads ADD COLUMN IF NOT EXISTS approved_by TEXT;

-- =========================================================
-- 59. Doorlooptijd per project — datum van het eerste klantcontact, om de
--    tijd tussen eerste contact en nu (of het verdere verloop) te kunnen
--    bijhouden. Puur een los datumveld; de doorlooptijd zelf wordt in de
--    applicatie berekend (vandaag - first_contact_date), niet opgeslagen.
-- =========================================================

ALTER TABLE finka_projects ADD COLUMN IF NOT EXISTS first_contact_date DATE;

-- =========================================================
-- 60. Extra projectstatus "On hold" — voor projecten die tijdelijk stilliggen
--    en dus niet in de normale fase-volgorde thuishoren. Bewust achteraan
--    (sort_order 6), zodat het faseoverzicht op het dashboard de gewone
--    volgorde Lead → Opgeleverd houdt en On hold er als aparte kolom
--    naast staat.
-- =========================================================

INSERT INTO finka_project_statuses (label, sort_order, color)
SELECT 'On hold', 6, '#A855F7'
WHERE NOT EXISTS (SELECT 1 FROM finka_project_statuses WHERE label = 'On hold');

-- =========================================================
-- 61. Mijlpaaldatums per project (akkoord op offerte / montage / afronding),
--    naast first_contact_date uit sectie 59 — samen vormen ze de tijdlijn van
--    een project.
--
--    Deze drie kolommen zijn bewust alleen een HANDMATIGE OVERSCHRIJVING:
--    NULL betekent "gebruik de automatische bron", namelijk
--      akkoord    -> finka_quotes.akkoord_at (moment van accorderen)
--      montage    -> mijlpaal 'montage_start' in finka_project_milestones
--      afronding  -> mijlpaal 'oplevering'   in finka_project_milestones
--    Zie projectDates() in src/lib/project-dates.ts, dat die samenvoeging op
--    één plek doet zodat elke pagina dezelfde datums laat zien.
-- =========================================================

ALTER TABLE finka_projects ADD COLUMN IF NOT EXISTS akkoord_date DATE;
ALTER TABLE finka_projects ADD COLUMN IF NOT EXISTS montage_date DATE;
ALTER TABLE finka_projects ADD COLUMN IF NOT EXISTS afronding_date DATE;

-- =========================================================
-- 62. "On hold sinds"-datum — wordt automatisch op vandaag gezet zodra een
--    project de status On hold krijgt, en weer leeggemaakt zodra het er weer
--    af gaat (zie EditProjectForm). Handmatig aanpasbaar voor het geval het
--    project al eerder stil kwam te liggen. De tijd dat een project stilligt
--    is altijd "tot vandaag" — er is bewust geen einddatum, want zodra het
--    weer loopt is de status (en dus deze datum) niet meer van toepassing.
-- =========================================================

ALTER TABLE finka_projects ADD COLUMN IF NOT EXISTS on_hold_since DATE;

-- =========================================================
-- 63. Klantportaal-activiteit — wat de klant zélf heeft gedaan (vragenlijst
--    ingevuld, document geaccordeerd), zodat staff dat op het project ziet
--    zonder alles na te lopen.
--
--    Bewust een eigen tabel i.p.v. afgaan op updated_at van de onderliggende
--    rijen: staff werkt diezelfde rijen ook bij (bv. een vraag verbergen),
--    wat dan als "klant heeft iets gedaan" zou tellen. Alleen de
--    portaal-API-routes schrijven hier.
--
--    UNIQUE(project_id, type, reference) houdt het per onderwerp bij één
--    regel: blijft de klant dezelfde vraag bijwerken, dan verschuift die ene
--    melding mee i.p.v. dat de lijst volloopt. seen_at NULL = nog niet door
--    staff gezien (het groene bolletje).
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_portal_activity (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES finka_projects(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('vragenlijst','document_akkoord')),
  reference TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  seen_at TIMESTAMPTZ,
  UNIQUE(project_id, type, reference)
);

CREATE INDEX IF NOT EXISTS finka_portal_activity_unseen_idx
  ON finka_portal_activity (project_id)
  WHERE seen_at IS NULL;

ALTER TABLE finka_portal_activity ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_portal_activity FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT ALL ON TABLE finka_portal_activity TO anon, authenticated, service_role;

-- =========================================================
-- 64. Zelf geüploade documenten per project (tekeningen, leidingwerkschema's,
--    facturen, ...) naast de automatisch bewaarde offerte-PDF's uit sectie 54.
--    Bewust een eigen tabel: finka_quote_downloads hangt aan een offerte-
--    versie met snapshot/diff, terwijl dit losse bestanden zijn zonder die
--    context. Beide verschijnen samen op het Documenten-tabblad en, indien
--    zichtbaar gemaakt, in het klantportaal — met dezelfde oog- en
--    akkoord-knoppen (visible_to_customer / approval_required).
-- =========================================================

INSERT INTO storage.buckets (id, name, public)
VALUES ('project-documenten', 'project-documenten', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Authenticated kunnen project-documenten uploaden"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'project-documenten');

CREATE POLICY "Authenticated kunnen project-documenten bijwerken"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'project-documenten');

CREATE POLICY "Authenticated kunnen project-documenten verwijderen"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'project-documenten');

CREATE TABLE IF NOT EXISTS finka_project_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES finka_projects(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  file_url TEXT NOT NULL,
  uploaded_by TEXT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  visible_to_customer BOOLEAN NOT NULL DEFAULT false,
  approval_required BOOLEAN NOT NULL DEFAULT false,
  approved_at TIMESTAMPTZ,
  approved_by TEXT
);

CREATE INDEX IF NOT EXISTS finka_project_documents_project_idx
  ON finka_project_documents (project_id, uploaded_at DESC);

ALTER TABLE finka_project_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_project_documents FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT ALL ON TABLE finka_project_documents TO anon, authenticated, service_role;

-- =========================================================
-- 65. Maat-klopt-formulier — de klant bevestigt via het portaal de maten en
--    afspraken van de keukenruimte, en tekent daarvoor.
--
--    Zelfde opzet als de checklist (secties 44/45): een standaardsjabloon in
--    Instellingen (categories + templates), dat bij "Formulier aanmaken" als
--    kopie naar het project gaat (finka_maatformulier_items). Vanaf dat
--    moment is het per project aan te passen — regels verbergen, hernoemen of
--    zelf toevoegen — zonder dat andere projecten of het sjabloon meebewegen.
--
--    type bepaalt hoe de klant antwoordt:
--      ja_nee / ja_nee_nvt  -> keuzeknoppen
--      tekst / getal        -> invulveld (getal met unit, bv. cm)
--      keuze                -> eigen opties uit `options`
--      afspraak             -> alleen tekst, geen antwoord (de afspraken
--                              onderaan het formulier)
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_maatformulier_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE finka_maatformulier_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_maatformulier_categories FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT ALL ON TABLE finka_maatformulier_categories TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS finka_maatformulier_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES finka_maatformulier_categories(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'tekst' CHECK (type IN ('ja_nee','ja_nee_nvt','tekst','getal','keuze','afspraak')),
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  unit TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE finka_maatformulier_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_maatformulier_templates FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT ALL ON TABLE finka_maatformulier_templates TO anon, authenticated, service_role;

-- Per project: de kopie van het sjabloon plus het antwoord van de klant.
-- category is losse tekst (label-snapshot), zelfde afweging als bij
-- finka_checklist_items: het kopje hernoemen in Instellingen mag lopende
-- formulieren niet veranderen.
CREATE TABLE IF NOT EXISTS finka_maatformulier_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES finka_projects(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  label TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'tekst' CHECK (type IN ('ja_nee','ja_nee_nvt','tekst','getal','keuze','afspraak')),
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  unit TEXT,
  answer TEXT,
  -- Anders dan de checklist standaard zichtbaar: dit formulier is er juist
  -- om door de klant ingevuld te worden. Staff kan losse regels verbergen.
  visible_to_customer BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS finka_maatformulier_items_project_idx
  ON finka_maatformulier_items (project_id, sort_order);

ALTER TABLE finka_maatformulier_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_maatformulier_items FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT ALL ON TABLE finka_maatformulier_items TO anon, authenticated, service_role;

-- Ondertekening: één rij per project, gezet zodra de klant in het portaal
-- akkoord geeft ("Met ondertekening van dit document gaat u akkoord met
-- bovenstaande gegevens en afspraken").
CREATE TABLE IF NOT EXISTS finka_maatformulier_signoff (
  project_id UUID PRIMARY KEY REFERENCES finka_projects(id) ON DELETE CASCADE,
  signed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  signed_by TEXT NOT NULL
);

ALTER TABLE finka_maatformulier_signoff ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_maatformulier_signoff FOR ALL TO authenticated USING (true) WITH CHECK (true);
GRANT ALL ON TABLE finka_maatformulier_signoff TO anon, authenticated, service_role;

INSERT INTO finka_maatformulier_categories (label, sort_order)
SELECT * FROM (VALUES
  ('In te vullen velden', 0),
  ('Gemaakte afspraken', 1),
  ('Overige afspraken', 2)
) AS seed(label, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM finka_maatformulier_categories);

INSERT INTO finka_maatformulier_templates (category_id, label, type, options, unit, sort_order)
SELECT c.id, t.label, t.type, to_jsonb(t.options), t.unit, t.sort_order
FROM (VALUES
  ('In te vullen velden', 'De locatie is bereikbaar per vrachtwagen', 'ja_nee', ARRAY[]::text[], NULL, 0),
  ('In te vullen velden', 'De keukenruimte is op verdieping', 'tekst', ARRAY[]::text[], NULL, 1),
  ('In te vullen velden', 'Indien op verdieping: is er een lift voor het transport van goederen', 'ja_nee_nvt', ARRAY[]::text[], NULL, 2),
  ('In te vullen velden', 'Indien op verdieping: is er een verhuislift nodig om de goederen te leveren', 'ja_nee_nvt', ARRAY[]::text[], NULL, 3),
  ('In te vullen velden', 'De smalste doorgang is', 'getal', ARRAY[]::text[], 'cm', 4),
  ('In te vullen velden', 'De hoogte van de afgewerkte vloer tot het plafond wordt', 'getal', ARRAY[]::text[], 'cm', 5),
  ('In te vullen velden', 'De afvoer van de afzuigkap is door middel van', 'keuze', ARRAY['Afvoer naar buiten','Recirculatie'], NULL, 6),
  ('In te vullen velden', 'Indien afvoer naar buiten: diameter doorvoer', 'getal', ARRAY[]::text[], 'cm', 7),
  ('In te vullen velden', 'Is er een naar binnen draaiend raam bij de kraan', 'ja_nee', ARRAY[]::text[], NULL, 8),
  ('In te vullen velden', 'Is er een vensterbank in de ruimte', 'ja_nee', ARRAY[]::text[], NULL, 9),
  ('In te vullen velden', 'Indien vensterbank: de onderkant hiervan is', 'getal', ARRAY[]::text[], 'cm', 10),

  ('Gemaakte afspraken', 'De hoeken worden haaks gemaakt (90 graden).', 'afspraak', ARRAY[]::text[], NULL, 0),
  ('Gemaakte afspraken', 'De wanden worden vlak en loodrecht afgewerkt.', 'afspraak', ARRAY[]::text[], NULL, 1),
  ('Gemaakte afspraken', 'De posities van de muren worden gemaakt zoals aangegeven op de boven- en vooraanzichten.', 'afspraak', ARRAY[]::text[], NULL, 2),
  ('Gemaakte afspraken', 'Indien van toepassing: de afvoer naar buiten van de kookafzuiging wordt geplaatst zoals aangegeven op het bovenaanzicht.', 'afspraak', ARRAY[]::text[], NULL, 3),
  ('Gemaakte afspraken', 'Indien van toepassing: het plafond wordt verstevigd ten behoeve van de eiland- of inbouwafzuiging.', 'afspraak', ARRAY[]::text[], NULL, 4),
  ('Gemaakte afspraken', 'Het leidingwerk wordt vóór levering van de keuken aangelegd volgens het leidingadvies.', 'afspraak', ARRAY[]::text[], NULL, 5),

  ('Overige afspraken', 'De keuken wordt besteld volgens de maatvoering zoals vermeld op onze tekeningen.', 'afspraak', ARRAY[]::text[], NULL, 0),
  ('Overige afspraken', 'Eventueel nieuw stucwerk is droog ten tijde van levering. Houdt u rekening met de droogtijd.', 'afspraak', ARRAY[]::text[], NULL, 1),
  ('Overige afspraken', 'Bij de levering is de keukenruimte vochtvrij, schoon en leeg.', 'afspraak', ARRAY[]::text[], NULL, 2),
  ('Overige afspraken', 'De afgewerkte vloer loopt door tot aan de muur. Wanneer dit niet mogelijk is, loopt de vloer tot maximaal 40 cm uit de muur en wordt hoogteverschil geëgaliseerd. Bij vrijstaande apparatuur wordt de vloer altijd doorgelegd tot de muur.', 'afspraak', ARRAY[]::text[], NULL, 3),
  ('Overige afspraken', 'De stopcontacten en muurschakelaars worden boven het werkblad en eventuele achterwand geplaatst.', 'afspraak', ARRAY[]::text[], NULL, 4),
  ('Overige afspraken', 'Indien u heeft gekozen voor montage, verwachten wij dat de keukenruimte gereed is op de dag van montage. Wanneer dit niet het geval is, zijn wij genoodzaakt de montage uit te stellen en hiervoor € 250,- kosten in rekening te brengen.', 'afspraak', ARRAY[]::text[], NULL, 5)
) AS t(category_label, label, type, options, unit, sort_order)
JOIN finka_maatformulier_categories c ON c.label = t.category_label
WHERE NOT EXISTS (SELECT 1 FROM finka_maatformulier_templates);

-- =========================================================
-- 66. Klantportaal-meldingen per tabblad i.p.v. per veld. Sectie 63 hield
--    één melding per vraag/document bij, waardoor één ingevulde vragenlijst
--    tientallen regels opleverde. `reference` is voortaan het tabblad zelf
--    ('vragenlijst' / 'maatformulier' / 'documenten'), zodat de bestaande
--    UNIQUE(project_id, type, reference) alle bewerkingen binnen dat tabblad
--    tot één melding samenvouwt.
-- =========================================================

ALTER TABLE finka_portal_activity DROP CONSTRAINT IF EXISTS finka_portal_activity_type_check;
ALTER TABLE finka_portal_activity ADD CONSTRAINT finka_portal_activity_type_check
  CHECK (type IN ('vragenlijst','document_akkoord','maatformulier'));

-- =========================================================
-- 67. Maat-klopt-formulier — sub-vragen die alleen verschijnen bij een
--    bepaald antwoord op de vraag erboven (bv. "Is er een afvoer aanwezig?"
--    → alleen bij "Nee" de vervolgvraag "Waar moet die komen?"). De relatie
--    hangt aan de vraag zelf (parent_id) in plaats van aan een aparte tabel:
--    een sub-vraag is gewoon een normale regel met een ouder + de
--    antwoordwaarde die 'm zichtbaar maakt (show_when_answer). Bewust maar
--    één niveau diep in de UI — dieper nesten maakt het formulier voor de
--    klant onnavolgbaar.
--
--    ON DELETE CASCADE: een sub-vraag heeft zonder z'n ouder geen betekenis,
--    dus die verdwijnt mee. show_when_answer bevat de letterlijke
--    antwoordtekst ('Ja'/'Nee'/'N.v.t.' of een eigen keuzeoptie) — zelfde
--    waarde als wat in answer terechtkomt, zodat vergelijken triviaal is.
-- =========================================================

ALTER TABLE finka_maatformulier_templates
  ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES finka_maatformulier_templates(id) ON DELETE CASCADE;
ALTER TABLE finka_maatformulier_templates
  ADD COLUMN IF NOT EXISTS show_when_answer TEXT;

ALTER TABLE finka_maatformulier_items
  ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES finka_maatformulier_items(id) ON DELETE CASCADE;
ALTER TABLE finka_maatformulier_items
  ADD COLUMN IF NOT EXISTS show_when_answer TEXT;

CREATE INDEX IF NOT EXISTS finka_maatformulier_templates_parent_idx
  ON finka_maatformulier_templates (parent_id);
CREATE INDEX IF NOT EXISTS finka_maatformulier_items_parent_idx
  ON finka_maatformulier_items (parent_id);

-- =========================================================
-- 68. Ontbrekende indexen op de kolommen waarop het dashboard filtert.
--    Bij de huidige omvang (tientallen projecten) doet Postgres gewoon een
--    seq scan en merk je er niets van — maar deze queries draaien op élke
--    paginaweergave en groeien mee met het aantal projecten/offertes. Puur
--    additief: geen kolom- of gedragswijziging, alleen sneller opzoeken.
-- =========================================================

CREATE INDEX IF NOT EXISTS finka_quotes_project_idx ON finka_quotes (project_id);
CREATE INDEX IF NOT EXISTS finka_checklist_items_project_idx ON finka_checklist_items (project_id);
CREATE INDEX IF NOT EXISTS finka_project_milestones_project_idx ON finka_project_milestones (project_id);
CREATE INDEX IF NOT EXISTS finka_projects_customer_idx ON finka_projects (customer_id);
CREATE INDEX IF NOT EXISTS finka_projects_archived_idx ON finka_projects (archived_at);
CREATE INDEX IF NOT EXISTS finka_connection_items_project_idx ON finka_connection_items (project_id);
CREATE INDEX IF NOT EXISTS finka_questionnaire_responses_project_idx ON finka_questionnaire_responses (project_id);
CREATE INDEX IF NOT EXISTS finka_email_queue_status_idx ON finka_email_queue (status);

-- =========================================================
-- 69. Standaardteksten — los instelbaar via Instellingen → Standaardteksten
--    (i.p.v. hardcoded in de code), zelfde één-rij-patroon als
--    finka_euroline_rates. Dit zijn alleen de vertrekpunten voor een NIEUWE
--    offerte/aansluitschema; een al aangemaakte offerte heeft haar eigen,
--    los bewerkbare tekst in finka_quotes en wijzigt dus niet met terugwerkende
--    kracht mee als deze standaardtekst later verandert (zelfde als bij de
--    Euroline-tarieven pas geldt voor nieuwe berekeningen).
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_default_texts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offerte_closing_quote TEXT NOT NULL DEFAULT 'Op naar een prachtig resultaat.',
  offerte_disclaimer_text TEXT NOT NULL DEFAULT 'Onder voorbehoud van definitieve prijzen en orderbevestiging door FINKA keukens.',
  offerte_connections_disclaimer TEXT NOT NULL DEFAULT 'Graag maten goed controleren. Wij zijn niet aansprakelijk voor verkeerd doorgegeven maten of niet gecontroleerde maten.',
  aansluitschema_let_op_notities TEXT NOT NULL DEFAULT '- Bij een kookeiland met daarboven een eilandafzuigkap moet het plafond ter plaatse van tenminste 50 kg draagkracht zijn; een deugdelijke constructie is vereist om de kap aan op te hangen.
- Het plafond moet afgewerkt zijn. Vraag hier vooraf advies over bij uw aannemer.
- Alle maten zijn hartmaten vanaf de afgewerkte vloer.
- De stopcontacten dienen vlak inbouw te zijn.
- Aansluitmaterialen zoals perilex stekker, afvoer syphon en dergelijke worden niet meegeleverd.
- Achter en onder de plaats waar apparatuur komt te staan, mag geen leidingwerk lopen.
- Alle stopcontacten moeten voorzien zijn van randaarde.
- Wanneer er een kickspace op de cv-installatie komt, wordt vooraf een kogelafsluitkraan gemonteerd.
- Oven en kookplaat moeten op verschillende groepen worden aangesloten.',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO finka_default_texts (id)
SELECT gen_random_uuid()
WHERE NOT EXISTS (SELECT 1 FROM finka_default_texts);

ALTER TABLE finka_default_texts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_default_texts FOR ALL TO authenticated USING (true) WITH CHECK (true);

GRANT ALL ON TABLE finka_default_texts TO anon, authenticated, service_role;
CREATE INDEX IF NOT EXISTS finka_project_financials_project_idx ON finka_project_financials (project_id);

-- =========================================================
-- 70. Levertijden Sachsen/Artego — dashboard-widget met handmatige
--    "Bijwerken"-knop (geen achtergrond-cron: Merel wilde expliciet geen
--    automatische/steeds-lopende check, alleen bijwerken op klik). Eén rij
--    per merk i.p.v. één rij met kolommen per merk, zodat een refresh van
--    het ene merk niet de updated_at van het andere aanraakt.
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_delivery_times (
  brand TEXT PRIMARY KEY CHECK (brand IN ('artego', 'sachsen')),
  summary TEXT NOT NULL DEFAULT '',
  source_email_date TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO finka_delivery_times (brand)
VALUES ('artego'), ('sachsen')
ON CONFLICT (brand) DO NOTHING;

ALTER TABLE finka_delivery_times ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_delivery_times FOR ALL TO authenticated USING (true) WITH CHECK (true);

GRANT ALL ON TABLE finka_delivery_times TO anon, authenticated, service_role;

-- =========================================================
-- 71. Leveranciers-documenten — nieuw linker sidebar-tabje "Leveranciers"
--    met een pagina per leverancier (finka_suppliers, al bestaand voor de
--    apparatuur-koppeling) waarop losse aantekeningen (hergebruikt de
--    bestaande finka_suppliers.notes-kolom) en een eigen mappenstructuur
--    met documenten staan. Mappen zijn zelf-refererend (parent_folder_id)
--    voor onbeperkte nesting; NULL parent = hoofdmap van de leverancier.
--    Zelfde patroon als project-documenten (sectie 64): publieke bucket,
--    obscuur pad via random UUID, upload altijd server-side via
--    /api/leveranciers/documenten/upload. Verwijderen van een map
--    cascadeert naar submappen en documenten erin (zelfde gedrag als een
--    bestandsbeheerder) — ruimt alleen de database-rij op, niet het
--    storage-object, zelfde bewuste keuze als finka_project_documents.
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_supplier_folders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID NOT NULL REFERENCES finka_suppliers(id) ON DELETE CASCADE,
  parent_folder_id UUID REFERENCES finka_supplier_folders(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS finka_supplier_folders_supplier_idx ON finka_supplier_folders (supplier_id);
CREATE INDEX IF NOT EXISTS finka_supplier_folders_parent_idx ON finka_supplier_folders (parent_folder_id);

CREATE TABLE IF NOT EXISTS finka_supplier_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID NOT NULL REFERENCES finka_suppliers(id) ON DELETE CASCADE,
  folder_id UUID REFERENCES finka_supplier_folders(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  file_url TEXT NOT NULL,
  size_bytes BIGINT,
  uploaded_by TEXT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS finka_supplier_documents_supplier_idx ON finka_supplier_documents (supplier_id);
CREATE INDEX IF NOT EXISTS finka_supplier_documents_folder_idx ON finka_supplier_documents (folder_id);

ALTER TABLE finka_supplier_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE finka_supplier_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users only" ON finka_supplier_folders FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated users only" ON finka_supplier_documents FOR ALL TO authenticated USING (true) WITH CHECK (true);

GRANT ALL ON TABLE finka_supplier_folders TO anon, authenticated, service_role;
GRANT ALL ON TABLE finka_supplier_documents TO anon, authenticated, service_role;

INSERT INTO storage.buckets (id, name, public)
VALUES ('leverancier-documenten', 'leverancier-documenten', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Authenticated kunnen leverancier-documenten uploaden"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'leverancier-documenten');

CREATE POLICY "Authenticated kunnen leverancier-documenten bijwerken"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'leverancier-documenten');

CREATE POLICY "Authenticated kunnen leverancier-documenten verwijderen"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'leverancier-documenten');

-- =========================================================
-- 72. Offerteregel-type "accessoire" — kranen/spoelbakken en los toebehoren
--    stonden tot nu toe als type 'apparaat' in de interne regels, waardoor
--    hun kostprijs automatisch in de kostenrij "Apparatuur" viel terwijl ze
--    bij de klant onder "Accessoires" horen. Met een eigen type voedt zo'n
--    regel voortaan de kostenrij "Accessoires" (zie displayedCost in
--    QuoteEditor.tsx). Bestaande regels blijven staan zoals ze zijn.
-- =========================================================

ALTER TABLE finka_quote_items DROP CONSTRAINT IF EXISTS finka_quote_items_type_check;
ALTER TABLE finka_quote_items ADD CONSTRAINT finka_quote_items_type_check
  CHECK (type IN ('apparaat','accessoire','product','dienst','maatwerk'));

-- =========================================================
-- 73. Configurator-sectie "accessoires" — kranen/spoelbakken en los
--    toebehoren krijgen een eigen sectie naast Apparatuur, zodat ze niet in
--    twee secties (en dus dubbel in de kostprijs) kunnen belanden. Zelfde
--    datavorm als de apparatuur-sectie (items + bijlagen + samenvatting),
--    maar met een eigen kostenrij ('accessoires') en offerteregel-type
--    ('accessoire', zie sectie 72). Bestaande kostenoverzichten houden NULL
--    en tellen dus gewoon geen accessoires mee.
-- =========================================================

ALTER TABLE finka_configurator_options DROP CONSTRAINT IF EXISTS finka_configurator_options_section_check;
ALTER TABLE finka_configurator_options ADD CONSTRAINT finka_configurator_options_section_check
  CHECK (section IN ('kasten', 'apparatuur', 'accessoires', 'werkblad', 'opslag'));

ALTER TABLE finka_configurator_scenarios
  ADD COLUMN IF NOT EXISTS accessoires_option_id UUID REFERENCES finka_configurator_options(id) ON DELETE SET NULL;

-- =========================================================
-- 74. Aansluitschema optioneel als bijlage in de klant-offerte — staff kan
--    ervoor kiezen om het interne aansluitschema (schema-tabel + tekening(en)
--    met pins, zelfde brondata als het tabblad Aansluitschema) ook aan het
--    einde van de klant-facing offerte toe te voegen, in de huisstijl van de
--    offerte i.p.v. de interne PDF-opmaak. Standaard uit (false) — bestaande
--    offertes tonen dus niets extra's totdat staff het bewust aanzet.
-- =========================================================

ALTER TABLE finka_quotes
  ADD COLUMN IF NOT EXISTS include_aansluitschema_bijlage BOOLEAN NOT NULL DEFAULT false;

-- =========================================================
-- 75. Inmeten als los aan/uit te vinken post in de Configurator-optie
--    "Opslag, levering en montage". Het bedrag stond alleen als
--    standaardwaarde (250) in de kostprijs-opbouw en kwam daardoor niet
--    terug in de klantprijs van een kostenoverzicht — dat verschilde dus
--    van de Offerte. Tarief hier instelbaar (Instellingen → Euroline-
--    tarieven), net als de andere posten. Bestaande opties hebben het
--    vinkje niet en rekenen dus 0, tot je het aanzet.
-- ==================================================
ALTER TABLE finka_euroline_rates ADD COLUMN IF NOT EXISTS inmeten_tarief NUMERIC NOT NULL DEFAULT 250;

-- =========================================================
-- 76. Betaaldatum per kostenregel (project-tabblad Financieel). Het
--    "Betaald"-vinkje legde alleen vast dát een bedrag bevestigd is, niet
--    wanneer. Wordt bij aanvinken op die dag gezet en is daarna handmatig
--    aan te passen; uitvinken wist de datum weer. Bestaande, al aangevinkte
--    regels houden NULL (datum onbekend) tot je er zelf een invult.
-- =========================================================

ALTER TABLE finka_project_financials ADD COLUMN IF NOT EXISTS betaald_op DATE;

-- =========================================================
-- 77. Projectstatus "Geannuleerd". Projecten met deze status verdwijnen uit
--    alle overzichten (dashboard, planning, projectenlijst, financieel
--    overzicht) maar blijven gewoon bestaan — via het statusfilter
--    "Geannuleerd" in de projectenlijst zijn ze terug te vinden, en op de
--    klantpagina blijven ze staan zodat de historie per klant compleet is.
--    Staat bewust achteraan (sort_order 7), na "On hold".
-- =========================================================

INSERT INTO finka_project_statuses (label, sort_order, color)
SELECT 'Geannuleerd', 7, '#EF4444'
WHERE NOT EXISTS (SELECT 1 FROM finka_project_statuses WHERE label = 'Geannuleerd');

-- =========================================================
-- 78. Brandstoftoeslag bij de Euroline-tarieven — percentage over het
--    leveringsbedrag (basis + alle leveringstoeslagen), zoals een vervoerder
--    die rekent. Anders dan de overige tarieven is dit dus geen euro-bedrag
--    maar een percentage. Per project aan/uit te vinken in de Configurator-
--    optie "Opslag, levering en montage"; het bedrag telt op in de kostenrij
--    Levering/transport en krijgt geen eigen rij. Standaard 0: zolang het
--    echte percentage niet is ingevuld verandert er niets aan de prijzen.
-- =========================================================

ALTER TABLE finka_euroline_rates ADD COLUMN IF NOT EXISTS brandstoftoeslag_percentage NUMERIC NOT NULL DEFAULT 0;
-- =========================================================
-- 79. Apparatuurpakketten — een zelf benoemde set apparaten uit de
--    bibliotheek (bv. "Siemens basis": oven + inductie + afzuigkap +
--    vaatwasser), samen te stellen op /apparatuur en vanuit elk project met
--    één klik in een Configurator-apparatuuroptie te zetten. appliance_ids
--    als array (volgorde = volgorde van toevoegen); een later uit de
--    bibliotheek verwijderd apparaat wordt bij toevoegen gewoon overgeslagen.
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_appliance_packages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  appliance_ids UUID[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE finka_appliance_packages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff only" ON finka_appliance_packages;
CREATE POLICY "Staff only" ON finka_appliance_packages FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff());
GRANT ALL ON TABLE finka_appliance_packages TO anon, authenticated, service_role;

-- =========================================================
-- 80. Kortingsregels op de offerte — lijst van { description, amount },
--    bedrag incl. BTW (zoals de klant 'm ziet). Wordt van de klantprijs
--    afgetrokken (total_price is dus ná korting) en in de klantversie als
--    losse regel met omschrijving getoond. De oude, nooit gebruikte kolom
--    korting_percentage blijft ongemoeid.
-- =========================================================

ALTER TABLE finka_quotes
  ADD COLUMN IF NOT EXISTS discounts JSONB NOT NULL DEFAULT '[]'::jsonb;

-- =========================================================
-- 81. Standaarddocumenten in het klantenportaal + klanttype.
--
--    finka_customers.customer_type: 'consument' (B2C) of 'bedrijf' (B2B),
--    aan te klikken op de klantkaart. Bestaande klanten worden 'consument'.
--
--    finka_standard_documents: documenten die bij élk project in het
--    portaal (tabblad Documenten) staan, zonder ze per project te uploaden —
--    bv. algemene voorwaarden en onderhoudsinstructies. Beheer via
--    Instellingen → Standaarddocumenten. Eén bron: een vervangen bestand
--    geldt meteen voor alle klanten. `audience` bepaalt wie het ziet:
--      iedereen  -> alle klanten
--      consument -> alleen klanten met customer_type 'consument' (B2C-voorwaarden)
--      bedrijf   -> alleen klanten met customer_type 'bedrijf'   (B2B-voorwaarden)
--    Bestanden staan in de bestaande bucket project-documenten onder
--    standaard/ (storage_path, om bij vervangen/verwijderen op te ruimen).
--    Het portaal leest via de service-role (zoals alle portaal-code), dus
--    alleen een staff-policy nodig.
-- =========================================================

ALTER TABLE finka_customers
  ADD COLUMN IF NOT EXISTS customer_type TEXT NOT NULL DEFAULT 'consument'
  CHECK (customer_type IN ('consument', 'bedrijf'));

CREATE TABLE IF NOT EXISTS finka_standard_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  audience TEXT NOT NULL DEFAULT 'iedereen' CHECK (audience IN ('iedereen', 'consument', 'bedrijf')),
  filename TEXT NOT NULL,
  file_url TEXT NOT NULL,
  storage_path TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE finka_standard_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff only" ON finka_standard_documents;
CREATE POLICY "Staff only" ON finka_standard_documents FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff());
GRANT ALL ON TABLE finka_standard_documents TO anon, authenticated, service_role;

-- =========================================================
-- 82. Versies van standaarddocumenten met een ingangsdatum.
--
--    Een nieuwe versie van bv. de algemene voorwaarden vervangt de oude niet,
--    maar komt ernaast in dezelfde reeks (series_id). valid_from = de dag
--    vanaf wanneer die versie geldt (NULL = vanaf het begin). Per project
--    toont het portaal per reeks de nieuwste versie die gold op de dag van
--    het eerste akkoord op een offerte (of vandaag, zonder akkoord) — zo
--    houden klanten die al akkoord gaven de voorwaarden van dat moment.
--    Bestaande documenten worden elk hun eigen reeks, geldig vanaf het begin.
-- =========================================================

-- featured: direct zichtbaar bovenaan het portaal (boven de tabbladen), met
-- bekijk- en downloadknop — bedoeld voor de algemene voorwaarden. Geldt per
-- reeks (alle versies krijgen dezelfde waarde).
ALTER TABLE finka_standard_documents
  ADD COLUMN IF NOT EXISTS series_id UUID,
  ADD COLUMN IF NOT EXISTS valid_from DATE,
  ADD COLUMN IF NOT EXISTS featured BOOLEAN NOT NULL DEFAULT false;

UPDATE finka_standard_documents SET series_id = id WHERE series_id IS NULL;

ALTER TABLE finka_standard_documents
  ALTER COLUMN series_id SET DEFAULT gen_random_uuid(),
  ALTER COLUMN series_id SET NOT NULL;

-- =========================================================
-- 83. Brandstoftoeslag zoals Euroline hem echt rekent (nagerekend op
--    factuur F2026-10676): over basislevering + basisopslag, de
--    leveringstoeslagen en de werkblad-levering — niet over extra lostijd,
--    extra opslag en extra verpakking (grondslag zit in de code, zie
--    computeEurolineTotals). Montage nog onbekend → los aan te vinken,
--    standaard uit. Plus nieuwe vaste post "werkblad extra verpakt".
-- =========================================================

ALTER TABLE finka_euroline_rates
  ADD COLUMN IF NOT EXISTS werkblad_extra_verpakking NUMERIC NOT NULL DEFAULT 75,
  ADD COLUMN IF NOT EXISTS brandstoftoeslag_over_installatie BOOLEAN NOT NULL DEFAULT false;

-- =========================================================
-- 84. Controle-status van apparatuur in de bibliotheek.
--
--    verified_at  = wanneer type/maten/specs voor het laatst tegen de
--                   fabrikant/leverancier zijn gecontroleerd (vinkje
--                   "Gecontroleerd" in het bewerkscherm, of een controle-
--                   ronde via Claude Code); NULL = staat op de lijst
--                   "Nog te controleren".
--    verification = { method, confidence, official_name, description, sources[] }.
--    Bestaande tabel → geen nieuwe GRANT nodig.
-- =========================================================
ALTER TABLE finka_appliances
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verification JSONB;

-- =========================================================
-- 85. Standaardteksten per offerteveld — een lijst kant-en-klare teksten
--    per invulveld van de offerte (field_key, zie QUOTE_TEXT_FIELDS in
--    src/lib/quote-text-snippets.ts), te beheren onder Instellingen →
--    Standaardteksten en in de offerte in te voegen via het knopje
--    "Standaardtekst" bij elk veld. Los van finka_default_texts (dat blijft
--    het automatische vertrekpunt voor een nieuwe offerte).
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_quote_text_snippets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  field_key TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS finka_quote_text_snippets_field_idx ON finka_quote_text_snippets (field_key, sort_order);

ALTER TABLE finka_quote_text_snippets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff only" ON finka_quote_text_snippets;
CREATE POLICY "Staff only" ON finka_quote_text_snippets FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff());

GRANT ALL ON TABLE finka_quote_text_snippets TO anon, authenticated, service_role;
-- 86. Planning: draaiboek vastgelegd, prio, eigen lijst personen/partijen,
--    fase ↔ projectstatus.
--
--    a. De draaiboek-kolommen (sjabloon: depends_on/due_days/
--       default_assignee/milestone_key; projectstap: template_id/nvt/
--       status/assigned_to/due_date/notes/unlocked_at) stonden al live maar
--       nog niet in dit bestand — hier idempotent vastgelegd.
--    b. priority op projectstappen en mijlpalen/algemene taken: staat
--       bovenaan /planning en bovenaan z'n fase.
--    c. finka_assignees: de keuzelijst voor "toegewezen aan" (was hard
--       gecodeerd Kieke/Merel/Leverancier/FINKA). assigned_to blijft tekst
--       (de naam) — de CHECK-constraints gaan eraf zodat nieuwe namen
--       werken. hidden i.p.v. verwijderen: oude toewijzingen blijven kloppen.
--    d. status_id op een fase (checklist-kopje): welke projectstatus erbij
--       hoort. Zo mag een fase een andere naam krijgen dan de status (de
--       code rekent op vaste statusnamen zoals 'Akkoord'). Gevuld op
--       gelijke naam, plus Afronding → Opgeleverd.
-- =========================================================

ALTER TABLE finka_checklist_templates
  ADD COLUMN IF NOT EXISTS depends_on UUID[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS due_days INTEGER,
  ADD COLUMN IF NOT EXISTS default_assignee TEXT,
  ADD COLUMN IF NOT EXISTS milestone_key TEXT;

ALTER TABLE finka_checklist_items
  ADD COLUMN IF NOT EXISTS template_id UUID REFERENCES finka_checklist_templates(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS nvt BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS status TEXT,
  ADD COLUMN IF NOT EXISTS assigned_to TEXT,
  ADD COLUMN IF NOT EXISTS due_date DATE,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS unlocked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS priority BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE finka_project_milestones
  ADD COLUMN IF NOT EXISTS priority BOOLEAN NOT NULL DEFAULT false;

-- Alle CHECK-constraints op de toewijs-kolommen weg (namen verschillen per
-- tabel/historie, dus opzoeken i.p.v. raden).
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT conrelid::regclass AS tbl, conname
    FROM pg_constraint
    WHERE contype = 'c'
      AND conrelid IN ('finka_project_milestones'::regclass, 'finka_checklist_items'::regclass, 'finka_checklist_templates'::regclass)
      AND (pg_get_constraintdef(oid) ILIKE '%assigned_to%' OR pg_get_constraintdef(oid) ILIKE '%default_assignee%')
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
  END LOOP;
END $$;

CREATE TABLE IF NOT EXISTS finka_assignees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL DEFAULT 'partij' CHECK (kind IN ('persoon', 'bedrijf', 'partij')),
  hidden BOOLEAN NOT NULL DEFAULT false,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE finka_assignees ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff only" ON finka_assignees;
CREATE POLICY "Staff only" ON finka_assignees FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff());
GRANT ALL ON TABLE finka_assignees TO anon, authenticated, service_role;

INSERT INTO finka_assignees (name, kind, sort_order) VALUES
  ('Merel', 'persoon', 0),
  ('Kieke', 'persoon', 1),
  ('FINKA', 'bedrijf', 2),
  ('Leverancier', 'partij', 3)
ON CONFLICT (name) DO NOTHING;

ALTER TABLE finka_checklist_categories
  ADD COLUMN IF NOT EXISTS status_id UUID REFERENCES finka_project_statuses(id) ON DELETE SET NULL;

UPDATE finka_checklist_categories c SET status_id = s.id
FROM finka_project_statuses s
WHERE c.status_id IS NULL
  AND (s.label = c.label OR (c.label = 'Afronding' AND s.label = 'Opgeleverd'));

-- =========================================================
-- 87. FINKA intern: aantekeningen en inspiratie (niet projectgebonden).
--
--    De to do's op die pagina zijn de bestaande algemene taken
--    (finka_project_milestones met project_id NULL) — geen nieuwe tabel.
--    Inspiratie-bestanden staan in de afgeschermde bucket 'intern': alleen
--    staff, openen via /api/bestand (zie src/lib/storage-url.ts).
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_internal_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  pinned BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE finka_internal_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff only" ON finka_internal_notes;
CREATE POLICY "Staff only" ON finka_internal_notes FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff());
GRANT ALL ON TABLE finka_internal_notes TO anon, authenticated, service_role;

-- kind: 'afbeelding' / 'bestand' (file_url + storage_path) of 'link' (url).
CREATE TABLE IF NOT EXISTS finka_internal_inspiration (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('afbeelding', 'bestand', 'link')),
  title TEXT NOT NULL DEFAULT '',
  note TEXT,
  url TEXT,
  file_url TEXT,
  storage_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE finka_internal_inspiration ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff only" ON finka_internal_inspiration;
CREATE POLICY "Staff only" ON finka_internal_inspiration FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff());
GRANT ALL ON TABLE finka_internal_inspiration TO anon, authenticated, service_role;

-- Afgeschermde bucket, max 20 MB per bestand.
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('intern', 'intern', false, 20971520)
ON CONFLICT (id) DO UPDATE SET public = false;

DROP POLICY IF EXISTS "Staff kan intern lezen" ON storage.objects;
DROP POLICY IF EXISTS "Staff kan intern uploaden" ON storage.objects;
DROP POLICY IF EXISTS "Staff kan intern bijwerken" ON storage.objects;
DROP POLICY IF EXISTS "Staff kan intern verwijderen" ON storage.objects;
CREATE POLICY "Staff kan intern lezen" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'intern' AND is_staff());
CREATE POLICY "Staff kan intern uploaden" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'intern' AND is_staff());
CREATE POLICY "Staff kan intern bijwerken" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'intern' AND is_staff());
CREATE POLICY "Staff kan intern verwijderen" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'intern' AND is_staff());

-- =========================================================
-- 88. Tijdregistratie per project.
--
--    Eén timer per staff-gebruiker: een rij met ended_at NULL is de
--    lopende timer (de unieke index dwingt af dat er per gebruiker maar
--    één tegelijk loopt). Wisselen van project = de lopende rij afsluiten
--    en een nieuwe beginnen. Zie src/lib/time-tracking.ts.
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_time_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES finka_projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  user_email TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT finka_time_entries_order CHECK (ended_at IS NULL OR ended_at >= started_at)
);
CREATE INDEX IF NOT EXISTS finka_time_entries_project_idx ON finka_time_entries(project_id);
CREATE UNIQUE INDEX IF NOT EXISTS finka_time_entries_one_running ON finka_time_entries(user_id) WHERE ended_at IS NULL;

ALTER TABLE finka_time_entries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff only" ON finka_time_entries;
CREATE POLICY "Staff only" ON finka_time_entries FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff());
GRANT ALL ON TABLE finka_time_entries TO anon, authenticated, service_role;

-- =========================================================
-- 89. Timer per persoon in plaats van per login.
--
--    Merel en Kieke werken op dezelfde login, maar willen allebei hun
--    eigen tijd op een project kunnen laten lopen, ook tegelijk. Elke
--    sessie krijgt daarom de naam van de persoon (uit finka_assignees,
--    soort 'persoon'); er loopt maximaal één timer per persoon. Oude
--    sessies zonder naam blijven bestaan en zijn achteraf een naam te
--    geven.
-- =========================================================

ALTER TABLE finka_time_entries ADD COLUMN IF NOT EXISTS person TEXT;
DROP INDEX IF EXISTS finka_time_entries_one_running;
CREATE UNIQUE INDEX IF NOT EXISTS finka_time_entries_one_running_person
  ON finka_time_entries(person) WHERE ended_at IS NULL AND person IS NOT NULL;

-- =========================================================
-- 90. Bedrijfsgegevens en accounts (/bedrijf).
--
--    a. finka_company_info: vaste velden (KvK, btw, IBAN, ...) als
--       sleutel/waarde; welke velden er zijn en in welke volgorde staat
--       in src/lib/bedrijfsgegevens.ts. Gewoon staff-only, zoals de rest.
--    b. finka_accounts: inloggegevens van leveranciers en diensten.
--       Wachtwoorden staan versleuteld (AES-256-GCM) in logins[].secret;
--       de sleutel (VAULT_ENCRYPTION_KEY) staat alleen op de server.
--       Bewust GEEN policy voor authenticated: alleen de server (service
--       role) leest en schrijft, na de staff-check en, voor wachtwoorden,
--       de pincode. Zie src/lib/kluis.ts.
--    c. finka_vault_settings: de pincode (scrypt-hash) en de teller voor
--       foute pogingen. Ook alleen service role.
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_company_info (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE finka_company_info ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff only" ON finka_company_info;
CREATE POLICY "Staff only" ON finka_company_info FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff());
GRANT ALL ON TABLE finka_company_info TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS finka_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  url TEXT,
  -- [{ label, username, secret }] — secret = versleuteld of null
  logins JSONB NOT NULL DEFAULT '[]',
  contacts TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE finka_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE finka_accounts FROM anon, authenticated;
GRANT ALL ON TABLE finka_accounts TO service_role;

CREATE TABLE IF NOT EXISTS finka_vault_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  pin_hash TEXT,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE finka_vault_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE finka_vault_settings FROM anon, authenticated;
GRANT ALL ON TABLE finka_vault_settings TO service_role;
INSERT INTO finka_vault_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- =========================================================
-- 91. Samples (stalen) onder Gereedschap → Samples.
--
--    finka_samples: de fysieke stalen die FINKA heeft (fronten, werkbladen,
--    grepen, ...). Eén rij = één fysiek exemplaar. Foto in de bestaande
--    bucket offer-images onder samples/ (storage_path, om bij vervangen/
--    verwijderen op te ruimen). size = maat van de staal (XL/L/M/S, leeg
--    = onbekend). price_group = prijsgroep (PG) van de leverancier, vrije
--    tekst omdat elke leverancier zijn eigen indeling heeft.
--
--    finka_sample_loans: uitleenhistorie. Een uitlening hoort bij een
--    project (en daarmee een klant) of, zonder project, bij een losse naam
--    in borrower_name (bv. een prospect). returned_at NULL = ligt nu nog
--    uit; een staal heeft hooguit één openstaande uitlening (unieke index).
--    Alleen intern gebruikt → staff-policy.
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_samples (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'anders'
    CHECK (category IN ('front', 'werkblad', 'greep', 'kleur', 'anders')),
  supplier_id UUID REFERENCES finka_suppliers(id) ON DELETE SET NULL,
  code TEXT,
  model TEXT,
  price_group TEXT,
  color TEXT,
  finish TEXT,
  size TEXT CHECK (size IN ('XL', 'L', 'M', 'S')),
  photo_url TEXT,
  storage_path TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Voor het geval de tabel al bestond zonder model, prijsgroep, kleur of maat.
ALTER TABLE finka_samples
  ADD COLUMN IF NOT EXISTS model TEXT,
  ADD COLUMN IF NOT EXISTS price_group TEXT,
  ADD COLUMN IF NOT EXISTS color TEXT,
  ADD COLUMN IF NOT EXISTS size TEXT CHECK (size IN ('XL', 'L', 'M', 'S'));

CREATE TABLE IF NOT EXISTS finka_sample_loans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sample_id UUID NOT NULL REFERENCES finka_samples(id) ON DELETE CASCADE,
  project_id UUID REFERENCES finka_projects(id) ON DELETE SET NULL,
  borrower_name TEXT,
  lent_at DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE,
  returned_at DATE,
  notes TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS finka_sample_loans_sample_idx ON finka_sample_loans(sample_id);
CREATE UNIQUE INDEX IF NOT EXISTS finka_sample_loans_one_open
  ON finka_sample_loans(sample_id) WHERE returned_at IS NULL;

ALTER TABLE finka_samples ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff only" ON finka_samples;
CREATE POLICY "Staff only" ON finka_samples FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff());
GRANT ALL ON TABLE finka_samples TO anon, authenticated, service_role;

ALTER TABLE finka_sample_loans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff only" ON finka_sample_loans;
CREATE POLICY "Staff only" ON finka_sample_loans FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff());
GRANT ALL ON TABLE finka_sample_loans TO anon, authenticated, service_role;

-- Modellenlijst per leverancier + soort. Bij een sample met die combinatie
-- wordt Model een keuzelijst en vult de gekozen regel de PG vanzelf in.
-- finka_samples.model blijft vrije tekst (geen FK), zodat samples van
-- leveranciers zonder lijst ook een model kunnen hebben. price_group '*' =
-- zoals in de catalogus: geen vaste prijsgroep. Beheer via Instellingen →
-- Sample-modellen.
CREATE TABLE IF NOT EXISTS finka_sample_models (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID NOT NULL REFERENCES finka_suppliers(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('front', 'werkblad', 'greep', 'kleur', 'anders')),
  name TEXT NOT NULL,
  price_group TEXT,
  catalog_page TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (supplier_id, category, name)
);

ALTER TABLE finka_sample_models ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff only" ON finka_sample_models;
CREATE POLICY "Staff only" ON finka_sample_models FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff());
GRANT ALL ON TABLE finka_sample_models TO anon, authenticated, service_role;

-- Sachsen-fronten uit "Overzicht Modellen" (catalogus, kolommen model/PG/pagina).
INSERT INTO finka_sample_models (supplier_id, category, name, price_group, catalog_page)
SELECT s.id, 'front', m.name, m.pg, m.page
FROM finka_suppliers s
CROSS JOIN (VALUES
  ('Adina', '4', '11.PG4.08'),
  ('Alina', '4', '11.PG4.06'),
  ('Amalia', '7', '11.WL.23'),
  ('Antonia', '6', '11.WL.17'),
  ('Belana', '2', '11.PG2.07'),
  ('Bonita', '7', '11.PG7.01'),
  ('Britta', '6', '11.WL.19'),
  ('Carmina', '3', '11.PG3.05'),
  ('Casa', '6', '11.WL.21'),
  ('Dana', '3', '11.PG3.03'),
  ('Debora', '6', '11.WL.18'),
  ('Donna', '6', '11.PG6.09'),
  ('Edda', '1', '11.PG1.01'),
  ('Fabia', '4', '11.PG4.10'),
  ('Fabiola', '*', '11.WL.06'),
  ('Ferra', '2', '11.PG2.10'),
  ('Fiora', '5', '11.PG5.03'),
  ('Flavia', '6', '11.WL.20'),
  ('Kara', '8', '11.PG8.01'),
  ('Kiara', '5', '11.PG5.02'),
  ('Lana', '2', '11.PG2.04'),
  ('Lara', '2', '11.PG2.02'),
  ('Leila', '7', '11.WL.12'),
  ('Leona', '*', '11.PG6.01'),
  ('Leonora', '7', '11.PG7.03'),
  ('Letizia', '*', '11.WL.08'),
  ('Lisa', '1', '11.PG1.02'),
  ('Luna', '4', '11.PG4.03'),
  ('Maja', '5', '11.PG5.01'),
  ('Nina', '4', '11.PG4.05'),
  ('Patrizia', '*', '11.WL.10'),
  ('Raja', '6', '11.PG6.07'),
  ('Rena', '3', '11.PG3.04'),
  ('Rica', '4', '11.PG4.02'),
  ('Roberta-L', '4', '11.PG4.04'),
  ('Ronda', '6', '11.PG6.08'),
  ('Samara', '3', '11.PG3.01'),
  ('Selma', '4', '11.PG4.01'),
  ('Senta', '3', '11.PG3.02'),
  ('Simona', '6', '11.WL.16'),
  ('Stana', '2', '11.PG2.08'),
  ('Stravia', '2', '11.PG2.06'),
  ('Tabea', '7', '11.WL.22'),
  ('Tania', '2', '11.PG2.01'),
  ('Tessa', '7', '11.PG7.02'),
  ('Thea', '3', '11.PG3.06')
) AS m(name, pg, page)
WHERE s.id = '1f216d82-95f6-439a-8817-34147b6a083e'
ON CONFLICT (supplier_id, category, name) DO NOTHING;

-- =========================================================
-- 92. Materiaal + uitvoering bij samples.
--
--    material: vaste keuzes (Fineer, Houtlook, Lak, Hoogglanslak, Glas, zie
--    SAMPLE_MATERIALS in src/lib/samples.ts) of zelf ingevuld via "Anders".
--    Zelf ingevulde materialen verschijnen daarna als optie in de keuzelijst
--    (afgeleid uit de bestaande samples, geen aparte tabel nodig).
--    veneer_execution: uitvoering, alleen ingevuld bij materiaal Fineer.
-- =========================================================

ALTER TABLE finka_samples
  ADD COLUMN IF NOT EXISTS material TEXT,
  ADD COLUMN IF NOT EXISTS veneer_execution TEXT;

-- =========================================================
-- 93. Eigen Euroline-tarieven.
--
--    custom_rates: zelf toegevoegde tarieven onder Instellingen →
--    Euroline-tarieven, als lijst { id, name, amount, category }. Per
--    project aan te vinken in de rekentool (euroline_inputs.custom_rate_ids,
--    in de bestaande JSON van de optie); telt dan mee in de gekozen kostenrij
--    (opslag/levering/installatie/service), zie computeEurolineTotals.
--    Niet in de grondslag van de brandstoftoeslag. Bestaande tabel → geen
--    nieuwe GRANT nodig.
-- =========================================================

ALTER TABLE finka_euroline_rates
  ADD COLUMN IF NOT EXISTS custom_rates JSONB NOT NULL DEFAULT '[]'::jsonb;

-- =========================================================
-- 94. Handmatige kernspec-regel per apparaat.
--
--    spec_summary_override: zelf geschreven kernspec-regel (de tekst tussen
--    haakjes in de offerte, bv. "nis 178 cm · 289L · energielabel E").
--    Ingevuld = gaat voor de automatisch opgebouwde regel, overal waar
--    getSpecSummary gebruikt wordt (bibliotheek, configurator, offertes).
--    Leeg = automatisch uit de specs. Bestaande tabel → geen nieuwe GRANT.
-- =========================================================

ALTER TABLE finka_appliances
  ADD COLUMN IF NOT EXISTS spec_summary_override TEXT;

-- =========================================================
-- 95. Configurator: onderdeel Maatwerk.
--
--    Nieuwe sectie 'maatwerk' (offerte uploaden of zelf invullen, zelfde
--    datavorm als werkblad zonder rekentool) met een eigen kostenrij
--    'maatwerk' in cost_breakdown (JSON, geen schemawijziging). Bestaande
--    kostenoverzichten houden NULL en tellen dus geen maatwerk mee.
--    Bestaande tabellen → geen nieuwe GRANT nodig.
-- =========================================================

ALTER TABLE finka_configurator_options DROP CONSTRAINT IF EXISTS finka_configurator_options_section_check;
ALTER TABLE finka_configurator_options ADD CONSTRAINT finka_configurator_options_section_check
  CHECK (section IN ('kasten', 'apparatuur', 'accessoires', 'werkblad', 'maatwerk', 'opslag'));

ALTER TABLE finka_configurator_scenarios
  ADD COLUMN IF NOT EXISTS maatwerk_option_id UUID REFERENCES finka_configurator_options(id) ON DELETE SET NULL;

-- =========================================================
-- 96. Extra werkblad-onderdelen.
--
--    extras: zelf toegevoegde onderdelen met vaste prijs onder Instellingen →
--    Werkbladprijzen, als lijst { id, name, amount }. Per werkblad-optie in
--    de Configurator aan te vinken (data.extra_ids); de prijzen tellen dan op
--    bij de kostprijs van die optie. Bestaande tabel → geen nieuwe GRANT.
-- =========================================================

ALTER TABLE finka_werkblad_rates
  ADD COLUMN IF NOT EXISTS extras JSONB NOT NULL DEFAULT '[]'::jsonb;

-- =========================================================
-- 97. Euroline-tarieven: eigen namen en vast/variabel per tarief.
--
--    rate_settings: per vast tarief (kolomnaam, bv. "levering_verhuislift")
--    { name?, variable? } — een eigen naam in plaats van de standaardnaam en
--    of de prijs per project aan te passen is (dan is de kolomwaarde het
--    voorstel). Eigen tarieven (custom_rates) hebben dezelfde vlag in hun
--    eigen lijst. Per project ingevulde bedragen staan in de Configurator-
--    optie (euroline_inputs.rate_overrides). Bestaande tabel → geen GRANT.
-- =========================================================

ALTER TABLE finka_euroline_rates
  ADD COLUMN IF NOT EXISTS rate_settings JSONB NOT NULL DEFAULT '{}'::jsonb;

-- =========================================================
-- 98. Werkbladprijzen: bewerkbare namen, eigen uitsparingen, vast/variabel.
--
--    cutout_list: uitsparingen als lijst { id, name, amount, variable? } —
--    vervangt het vaste trio in cutouts (kookplaat/spoelbak/kraan), dat bij
--    opslaan wel bijgewerkt blijft voor oudere code. Leeg = afgeleid uit
--    cutouts. service_settings: per dienst (hoekverbinding, inmeten,
--    montage, transport) { name?, variable? }. Materialen en diktes dragen
--    hun eigen supplier/variable in de bestaande JSON-lijsten. Per project
--    aangepaste bedragen staan in de rekentool-invoer
--    (werkblad_calc_inputs / calc_inputs.rate_overrides). Bestaande tabel →
--    geen nieuwe GRANT.
-- =========================================================

ALTER TABLE finka_werkblad_rates
  ADD COLUMN IF NOT EXISTS cutout_list JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS service_settings JSONB NOT NULL DEFAULT '{}'::jsonb;

-- =========================================================
-- 99. Sample instellingen: namen van velden en eigen keuzelijsten.
--
--    finka_sample_settings: één rij (id = 1) met
--    - labels / placeholders: eigen naam en voorbeeldtekst per veld van het
--      sampleformulier ({ veldsleutel: tekst }); ontbreekt = standaard.
--    - categories: [{ key, label }] voor "Soort"; sizes / materials: lijsten
--      met tekst. NULL = de standaardlijst uit de code.
--    - veneer_material: materiaal waarbij het veld Uitvoering verschijnt.
--    De vaste CHECKs op soort en maat vervallen, zodat eigen soorten en
--    maten opgeslagen kunnen worden. Materialen worden gevuld met de vaste
--    lijst plus wat al via "Anders" bij samples is ingevuld.
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_sample_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  labels JSONB NOT NULL DEFAULT '{}'::jsonb,
  placeholders JSONB NOT NULL DEFAULT '{}'::jsonb,
  categories JSONB,
  sizes JSONB,
  materials JSONB,
  veneer_material TEXT DEFAULT 'Fineer',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE finka_sample_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff only" ON finka_sample_settings;
CREATE POLICY "Staff only" ON finka_sample_settings FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff());
GRANT ALL ON TABLE finka_sample_settings TO authenticated, service_role;

INSERT INTO finka_sample_settings (id, materials)
SELECT 1, jsonb_agg(m ORDER BY ord, m)
FROM (
  SELECT m, ord FROM unnest(ARRAY['Fineer', 'Houtlook', 'Lak', 'Hoogglanslak', 'Glas']) WITH ORDINALITY AS t(m, ord)
  UNION
  SELECT DISTINCT trim(material), 1000
  FROM finka_samples
  WHERE trim(coalesce(material, '')) <> ''
    AND lower(trim(material)) NOT IN ('fineer', 'houtlook', 'lak', 'hoogglanslak', 'glas')
) x
ON CONFLICT (id) DO NOTHING;

DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conrelid::regclass AS tbl, conname
    FROM pg_constraint
    WHERE contype = 'c'
      AND conrelid IN ('finka_samples'::regclass, 'finka_sample_models'::regclass)
      AND (pg_get_constraintdef(oid) ILIKE '%category%' OR pg_get_constraintdef(oid) ILIKE '%size%')
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', c.tbl, c.conname);
  END LOOP;
END $$;

-- =========================================================
-- 100. Afspraken in Google Agenda (contact@finkakeukens.nl).
--
--    finka_project_milestones krijgt een begin- en eindtijd en de
--    koppeling met Google Agenda: in_google_calendar (deze afspraak hoort in
--    de agenda), with_meet (Google Meet-link erbij), invite_customer
--    (uitnodiging naar het e-mailadres van de klant), plus wat Google
--    teruggeeft: google_event_id, meet_link en de laatste fout.
--    finka_google_calendar_token: de koppeling met het Google-account (één
--    rij). Bewust zonder policy voor authenticated: alleen de server
--    (service role) leest en schrijft het token. Zie src/lib/google-calendar.ts.
-- =========================================================

ALTER TABLE finka_project_milestones
  ADD COLUMN IF NOT EXISTS start_time TIME,
  ADD COLUMN IF NOT EXISTS end_time TIME,
  ADD COLUMN IF NOT EXISTS in_google_calendar BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS with_meet BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS invite_customer BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS google_event_id TEXT,
  ADD COLUMN IF NOT EXISTS meet_link TEXT,
  ADD COLUMN IF NOT EXISTS google_sync_error TEXT;

CREATE TABLE IF NOT EXISTS finka_google_calendar_token (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  refresh_token TEXT NOT NULL,
  account_email TEXT,
  calendar_id TEXT NOT NULL DEFAULT 'primary',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE finka_google_calendar_token ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE finka_google_calendar_token FROM anon, authenticated;
GRANT ALL ON TABLE finka_google_calendar_token TO service_role;

-- =========================================================
-- 101. Keuzemodule klantportaal: feedback per kast.
--
--    finka_catalogi / finka_catalogus_items: de ingelezen Sachsenküchen-
--    catalogus (SK130). Eén catalogus is actief; "Catalogus vernieuwen"
--    (Instellingen → Catalogus) leest een nieuwe PDF in en maakt die actief.
--    Items per soort: corpus, werkblad, greep, model, kast (prijzen = 8
--    prijsgroepen), accessoire (prijzen = één prijs). Prijzen in brutopunten.
--    Staalafbeeldingen staan in de publieke bucket 'catalogus'.
--
--    finka_projects.keuzemodule_actief: alleen projecten waar dit aan staat
--    tonen de module in het klantportaal.
--
--    finka_keuzemodule: instellingen per project (voorstel uit Winner Flex,
--    prijsgroep, plattegrond, huidige ronde).
--    finka_keuzemodule_kasten: de kasten per project (positie, code, soort,
--    vak op de plattegrond, wat al in het ontwerp zit, afbeelding en
--    toelichting in data).
--    finka_keuzemodule_feedback: de keuzes van de klant per ronde; 'concept'
--    tot de klant op "Feedback insturen" drukt.
--    Alles staff-only; het portaal leest en schrijft via API-routes met de
--    service-role (zelfde model als de rest van het portaal).
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_catalogi (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  titel TEXT NOT NULL,
  bestandsnaam TEXT,
  actief BOOLEAN NOT NULL DEFAULT false,
  aantallen JSONB NOT NULL DEFAULT '{}'::jsonb,
  waarschuwingen JSONB NOT NULL DEFAULT '[]'::jsonb,
  ingelezen_door TEXT,
  ingelezen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS finka_catalogi_een_actief ON finka_catalogi (actief) WHERE actief;

CREATE TABLE IF NOT EXISTS finka_catalogus_items (
  id BIGSERIAL PRIMARY KEY,
  catalogus_id UUID NOT NULL REFERENCES finka_catalogi(id) ON DELETE CASCADE,
  soort TEXT NOT NULL CHECK (soort IN ('corpus', 'werkblad', 'greep', 'model', 'kast', 'accessoire')),
  code TEXT NOT NULL,
  naam TEXT,
  prijzen JSONB,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  afbeelding_url TEXT
);
CREATE INDEX IF NOT EXISTS finka_catalogus_items_lookup ON finka_catalogus_items (catalogus_id, soort, code);

ALTER TABLE finka_projects ADD COLUMN IF NOT EXISTS keuzemodule_actief BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS finka_keuzemodule (
  project_id UUID PRIMARY KEY REFERENCES finka_projects(id) ON DELETE CASCADE,
  bron_url TEXT,
  bron_naam TEXT,
  model TEXT,
  prijsgroep INT CHECK (prijsgroep BETWEEN 1 AND 8),
  voorstel JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- getekende plattegrond: kader + muren (uit het Winner Flex-bovenaanzicht)
  plattegrond JSONB,
  -- uit = de klant ziet nergens meer- of minderprijzen (de server stuurt ze niet mee)
  prijzen_tonen BOOLEAN NOT NULL DEFAULT true,
  ronde INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS finka_keuzemodule_kasten (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES finka_projects(id) ON DELETE CASCADE,
  positie TEXT NOT NULL,
  code TEXT NOT NULL,
  omschrijving TEXT,
  soort TEXT NOT NULL DEFAULT 'overig' CHECK (soort IN ('lade', 'hoog', 'spoel', 'afval', 'apparaat', 'wand', 'overig')),
  breedte INT,
  wand TEXT,
  -- vak op de plattegrond {x,y,w,h,lx,ly,front,wand}
  vak JSONB,
  inbegrepen TEXT[] NOT NULL DEFAULT '{}',
  -- Overige gegevens per kast, bv. het voorgestelde apparaat bij een apparaatkast.
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  zichtbaar BOOLEAN NOT NULL DEFAULT true,
  volgorde INT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS finka_keuzemodule_kasten_project ON finka_keuzemodule_kasten (project_id, volgorde);

CREATE TABLE IF NOT EXISTS finka_keuzemodule_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES finka_projects(id) ON DELETE CASCADE,
  ronde INT NOT NULL DEFAULT 1,
  keuzes JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'concept' CHECK (status IN ('concept', 'ingestuurd')),
  ingestuurd_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (project_id, ronde)
);

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['finka_catalogi', 'finka_catalogus_items', 'finka_keuzemodule', 'finka_keuzemodule_kasten', 'finka_keuzemodule_feedback']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "Staff only" ON %I', t);
    EXECUTE format('CREATE POLICY "Staff only" ON %I FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff())', t);
    EXECUTE format('GRANT ALL ON TABLE %I TO authenticated, service_role', t);
  END LOOP;
END $$;
GRANT USAGE, SELECT ON SEQUENCE finka_catalogus_items_id_seq TO authenticated, service_role;

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('catalogus', 'catalogus', true, 5242880)
ON CONFLICT (id) DO UPDATE SET public = true;
DROP POLICY IF EXISTS "Staff kan catalogus uploaden" ON storage.objects;
DROP POLICY IF EXISTS "Staff kan catalogus bijwerken" ON storage.objects;
DROP POLICY IF EXISTS "Staff kan catalogus verwijderen" ON storage.objects;
DROP POLICY IF EXISTS "Staff kan catalogus lezen" ON storage.objects;
CREATE POLICY "Staff kan catalogus lezen" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'catalogus' AND is_staff());
CREATE POLICY "Staff kan catalogus uploaden" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'catalogus' AND is_staff());
CREATE POLICY "Staff kan catalogus bijwerken" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'catalogus' AND is_staff());
CREATE POLICY "Staff kan catalogus verwijderen" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'catalogus' AND is_staff());

-- Melding op het project als de klant in de keuzemodule iets doet.
ALTER TABLE finka_portal_activity DROP CONSTRAINT IF EXISTS finka_portal_activity_type_check;
ALTER TABLE finka_portal_activity ADD CONSTRAINT finka_portal_activity_type_check
  CHECK (type IN ('vragenlijst','document_akkoord','maatformulier','keuzemodule'));

-- =========================================================
-- 102. Keuzemodule: opties aan/uit (Instellingen → Keuzemodule-opties).
--
--    Eén rij per optie die FINKA bewust aan of uit heeft gezet; zonder rij
--    geldt de standaard uit de code (alles aan, behalve de extra's aan de
--    wand). Sleutels: kast:<key>, wand:<key>, algemeen:<key>.
--    Staff-only; het portaal leest via de service-role.
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_keuzemodule_opties (
  sleutel TEXT PRIMARY KEY,
  aan BOOLEAN NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE finka_keuzemodule_opties ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff only" ON finka_keuzemodule_opties;
CREATE POLICY "Staff only" ON finka_keuzemodule_opties FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff());
GRANT ALL ON TABLE finka_keuzemodule_opties TO authenticated, service_role;

-- =========================================================
-- 103. Keuzes per project (zoals keuzes.finkakeukens.nl).
--
--    finka_project_keuzes: per project de vragen die de klant in het
--    portaal (tabblad Keuzes) beantwoordt. options is een lijst
--    [{ id, label, photo_url, link, price }], price = meerprijs incl. btw
--    of null. De klant kiest één optie (choice = optie-id) of
--    'weet_niet', met een optionele opmerking. Staff zet per vraag met
--    visible_to_customer of de klant hem ziet. Op finka_projects staat
--    wanneer en door wie de keuzes definitief zijn verstuurd; daarna kan de
--    klant niets meer wijzigen tot staff het heropent.
--    De klant schrijft nooit rechtstreeks: dat loopt via /api/portaal/keuzes
--    (service role), vandaar "Staff only".
-- =========================================================

CREATE TABLE IF NOT EXISTS finka_project_keuzes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES finka_projects(id) ON DELETE CASCADE,
  sort_order INT NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  description TEXT,
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  visible_to_customer BOOLEAN NOT NULL DEFAULT false,
  choice TEXT,
  comment TEXT,
  answered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS finka_project_keuzes_project_idx ON finka_project_keuzes(project_id, sort_order);
ALTER TABLE finka_project_keuzes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff only" ON finka_project_keuzes;
CREATE POLICY "Staff only" ON finka_project_keuzes FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff());
GRANT ALL ON TABLE finka_project_keuzes TO authenticated, service_role;

ALTER TABLE finka_projects
  ADD COLUMN IF NOT EXISTS keuzes_submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS keuzes_submitted_by TEXT;

ALTER TABLE finka_portal_activity DROP CONSTRAINT IF EXISTS finka_portal_activity_type_check;
ALTER TABLE finka_portal_activity ADD CONSTRAINT finka_portal_activity_type_check
  CHECK (type IN ('vragenlijst','document_akkoord','maatformulier','keuzemodule','keuzes'));

-- =========================================================
-- 104. Keuzes: meerdere antwoorden per vraag.
--
--    multiple = de klant mag meerdere opties aanvinken; choice bevat dan
--    de gekozen optie-id's komma-gescheiden. Bestaande tabel → geen GRANT.
-- =========================================================

ALTER TABLE finka_project_keuzes ADD COLUMN IF NOT EXISTS multiple BOOLEAN NOT NULL DEFAULT false;

-- 105. WhatsApp-berichten (Instellingen → Standaardteksten): meervoudige
-- versie naast de enkelvoudige (body).
ALTER TABLE finka_quote_text_snippets ADD COLUMN IF NOT EXISTS body_plural TEXT NOT NULL DEFAULT '';

-- =========================================================
-- 106. Aansluitschema: inleidende tekst bovenaan het schema aanpasbaar
--    via Instellingen → Standaardteksten. Bestaande tabel → geen GRANT.
-- =========================================================

ALTER TABLE finka_default_texts ADD COLUMN IF NOT EXISTS aansluitschema_intro TEXT NOT NULL DEFAULT 'Voordat de keuken gemonteerd kan worden, is het van belang dat een aantal zaken met betrekking tot de leidingen goed geregeld is. Indien u rekening houdt met onderstaande richtlijnen, kunnen wij ervoor zorgen dat uw keuken strak, netjes en helemaal volgens uw wensen geplaatst wordt. Alleen de aangekruiste regels zijn van toepassing op dit project; alle maten zijn hartmaten gemeten vanaf de afgewerkte vloer.';
-- 107. Algemene afspraken op /planning: mijlpaal zonder project die in de
-- weekagenda staat (en eventueel in Google Agenda), niet bij de to do's van
-- FINKA intern. Ook project_id NULL, maar is_afspraak = true.
ALTER TABLE finka_project_milestones ADD COLUMN IF NOT EXISTS is_afspraak BOOLEAN NOT NULL DEFAULT false;

-- 108. Restvoorraad (Gereedschap → Restvoorraad): spullen die over zijn,
-- bijv. van montages van andere keukens. Waar het ligt, waar het vandaan
-- komt en of het al gereserveerd/gebruikt is (target_project_id = voor/bij
-- welk project).
CREATE TABLE IF NOT EXISTS finka_stock_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  category TEXT,
  quantity TEXT,
  dimensions TEXT,
  location TEXT,
  photo_url TEXT,
  notes TEXT,
  source_project_id UUID REFERENCES finka_projects(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'beschikbaar' CHECK (status IN ('beschikbaar', 'gereserveerd', 'gebruikt')),
  target_project_id UUID REFERENCES finka_projects(id) ON DELETE SET NULL,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE finka_stock_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff only" ON finka_stock_items;
CREATE POLICY "Staff only" ON finka_stock_items FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff());
GRANT ALL ON TABLE finka_stock_items TO authenticated, service_role;

-- 109. Samples: aantal exemplaren van hetzelfde sample, zodat een staal die
-- meerdere keren in huis is één regel blijft. Dan kan hij ook meerdere keren
-- tegelijk uitgeleend zijn — de index "hooguit één open uitlening" (91)
-- vervalt; het dashboard bewaakt dat er niet meer uitstaan dan het aantal.
ALTER TABLE finka_samples ADD COLUMN IF NOT EXISTS quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1);
DROP INDEX IF EXISTS finka_sample_loans_one_open;

-- 110. Projectnotities: prio-uitroepteken voor wat belangrijk is (bijv. vóór
-- het bestellen). Prio-notities staan bovenaan en tellen mee op de knop
-- "Notities".
ALTER TABLE finka_project_notes ADD COLUMN IF NOT EXISTS priority BOOLEAN NOT NULL DEFAULT false;

-- 111. Montage-instructies (project → tabblad Montage): per wand een
-- vooraanzicht-afbeelding (overgenomen uit het aansluitschema/de offerte of
-- los geüpload) met genummerde punten, plus notities voor de monteurs.
-- wall_id NULL = algemene notitie; x/y NULL = notitie voor de hele wand,
-- anders de plek op de afbeelding als fractie (0-1), net als de
-- aansluitpunten in het aansluitschema.
CREATE TABLE IF NOT EXISTS finka_montage_walls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES finka_projects(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS finka_montage_walls_project ON finka_montage_walls (project_id);
ALTER TABLE finka_montage_walls ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff only" ON finka_montage_walls;
CREATE POLICY "Staff only" ON finka_montage_walls FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff());
GRANT ALL ON TABLE finka_montage_walls TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS finka_montage_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES finka_projects(id) ON DELETE CASCADE,
  wall_id UUID REFERENCES finka_montage_walls(id) ON DELETE CASCADE,
  x DOUBLE PRECISION,
  y DOUBLE PRECISION,
  kast TEXT,
  body TEXT NOT NULL,
  priority BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS finka_montage_notes_project ON finka_montage_notes (project_id);
ALTER TABLE finka_montage_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff only" ON finka_montage_notes;
CREATE POLICY "Staff only" ON finka_montage_notes FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff());
GRANT ALL ON TABLE finka_montage_notes TO authenticated, service_role;

-- 112. Montage: per wand een gemarkeerd vak op de plattegrond (fracties
-- 0-1: {x, y, w, h}), in de kleur van die wand — zie wallColor() in
-- src/lib/montage.ts.
ALTER TABLE finka_montage_walls ADD COLUMN IF NOT EXISTS plan_rect JSONB;

-- 113. Montage: eigen plattegrond per project (tabblad Montage), als de
-- offerte er geen heeft of er een andere nodig is. NULL = die van de offerte.
-- Opmerkingen óp de plattegrond zijn finka_montage_notes met wall_id NULL en
-- x/y gevuld (wall_id NULL zonder x/y = algemene notitie).
ALTER TABLE finka_projects ADD COLUMN IF NOT EXISTS montage_plattegrond_url TEXT;

-- 114. Financieel-tabblad: meerdere betalingen per kostencategorie (bijv.
-- meerdere service-rekeningen), elk met een omschrijving, datum en bedrag.
-- Zodra een categorie betalingen heeft, is werkelijk_bedrag de som daarvan
-- (het dashboard houdt dat bij), zodat /financieel ongewijzigd blijft kloppen.
CREATE TABLE IF NOT EXISTS finka_project_financial_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  financial_id UUID NOT NULL REFERENCES finka_project_financials(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES finka_projects(id) ON DELETE CASCADE,
  omschrijving TEXT NOT NULL DEFAULT '',
  bedrag NUMERIC(10,2) NOT NULL DEFAULT 0,
  datum DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS finka_project_financial_lines_project ON finka_project_financial_lines (project_id);
ALTER TABLE finka_project_financial_lines ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff only" ON finka_project_financial_lines;
CREATE POLICY "Staff only" ON finka_project_financial_lines FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff());
GRANT ALL ON TABLE finka_project_financial_lines TO authenticated, service_role;

-- 115. Betalingen per kostencategorie: elk een eigen vinkje "betaald". datum
-- is voortaan de betaaldatum (gezet bij aanvinken, gewist bij uitvinken; niet
-- meer zichtbaar) — de PNL per maand gebruikt 'm. Zijn alle betalingen van een
-- categorie betaald, dan zet het dashboard de categorie zelf ook op betaald.
ALTER TABLE finka_project_financial_lines ADD COLUMN IF NOT EXISTS betaald BOOLEAN NOT NULL DEFAULT false;
-- De datums die bij het aanmaken automatisch op "vandaag" zijn gezet, zijn
-- geen betaaldatums: leegmaken zolang de betaling niet is aangevinkt.
UPDATE finka_project_financial_lines SET datum = NULL WHERE betaald = false;

-- 116. Betaling gekoppeld aan een inkoopfactuur of bonnetje in Moneybird
-- (tabblad Financieel → Kosten uit Moneybird), zodat hetzelfde document niet
-- twee keer wordt toegevoegd.
ALTER TABLE finka_project_financial_lines ADD COLUMN IF NOT EXISTS moneybird_document_id TEXT;

-- 117. Standaardonderdeel per leverancier (Moneybird-contact) bij "Kosten uit
-- Moneybird" in het Financieel-tabblad: staat bij het toevoegen alvast
-- gekozen, per factuur aan te passen.
CREATE TABLE IF NOT EXISTS finka_supplier_cost_categories (
  moneybird_contact_id TEXT PRIMARY KEY,
  supplier_name TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE finka_supplier_cost_categories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff only" ON finka_supplier_cost_categories;
CREATE POLICY "Staff only" ON finka_supplier_cost_categories FOR ALL TO authenticated USING (is_staff()) WITH CHECK (is_staff());
GRANT ALL ON TABLE finka_supplier_cost_categories TO authenticated, service_role;
-- Keukenleveranciers: altijd keukenkastjes.
INSERT INTO finka_supplier_cost_categories (moneybird_contact_id, supplier_name, category) VALUES
  ('499047407487550907', 'Sachsenküchen H.-J. Ebert GmbH', 'keukenkastjes'),
  ('492748032934151362', 'Artego Küchen GmbH & Ko.KG', 'keukenkastjes')
ON CONFLICT (moneybird_contact_id) DO NOTHING;

-- 118. Standaard kostenonderdeel per leverancier staat voortaan bij de
-- leverancier zelf (Leveranciers → kolom "Standaard kostenonderdeel"), niet
-- meer in een losse tabel (117). De Moneybird-leverancier wordt op naam
-- gekoppeld (zie supplierForMoneybirdName in src/lib/moneybird.ts).
ALTER TABLE finka_suppliers ADD COLUMN IF NOT EXISTS default_cost_category TEXT;
UPDATE finka_suppliers SET default_cost_category = 'keukenkastjes' WHERE name IN ('Sachsen', 'Artego') AND default_cost_category IS NULL;
DROP TABLE IF EXISTS finka_supplier_cost_categories;
