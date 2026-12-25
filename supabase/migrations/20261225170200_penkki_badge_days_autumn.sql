-- Penkistä Nousee: ilmoitus myös suklaapäivän (7.7.), kahvipäivän (1.10.), korvapuustipäivän (4.10.), epäonnistumisen päivän (13.10.) ja sinkkujen päivän (11.11.) merkistä. Muuten sama funktio kuin ennen.
create or replace function penkki.badge_days(p_year integer) returns table (name text, emoji text, day_from date, day_to date)
language plpgsql immutable set search_path = ''
as $$
declare
  a integer := p_year % 19;
  b integer := p_year / 100;
  c integer := p_year % 100;
  h integer;
  l integer;
  n integer;
  easter date;
  midsummer date := make_date(p_year, 6, 26) - (extract(dow from make_date(p_year, 6, 26))::integer + 1) % 7;
begin
  -- Pääsiäissunnuntai (Meeus–Jones–Butcher)
  h := (19 * a + b - b / 4 - (b - (b + 8) / 25 + 1) / 3 + 15) % 30;
  l := (32 + 2 * (b % 4) + 2 * (c / 4) - h - c % 4) % 7;
  n := h + l - 7 * ((a + 11 * h + 22 * l) / 451) + 114;
  easter := make_date(p_year, n / 31, n % 31 + 1);
  return query
  select d.name, d.emoji, d.day - d.before, d.day + d.after
  from (values
    ('Uuden vuoden startti', '🎆', make_date(p_year, 1, 1), 2, 2),
    ('Pääsiäismuna', '🐣', easter, 2, 2),
    ('Vappupumppi', '🎈', make_date(p_year, 5, 1), 2, 1),
    ('Juhannusnosto', '🌞', midsummer, 2, 0),
    ('Itsenäinen suoritus', '🇫🇮', make_date(p_year, 12, 6), 2, 2),
    ('Joulupunnerrus', '🎅', make_date(p_year, 12, 25), 2, 2),
    ('Runebergin torttu', '🧁', make_date(p_year, 2, 5), 0, 0),
    ('Saamelaisten kansallispäivä', '💙', make_date(p_year, 2, 6), 0, 0),
    ('Sydämellinen nosto', '💝', make_date(p_year, 2, 14), 0, 0),
    ('Sammon takoja', '🔨', make_date(p_year, 2, 28), 0, 0),
    ('Ei aprillipila', '🤡', make_date(p_year, 4, 1), 0, 0),
    ('Voiman päivä', '🌌', make_date(p_year, 5, 4), 0, 0),
    ('Suklaalevyt', '🍫', make_date(p_year, 7, 7), 0, 0),
    ('Kahvipumppi', '☕', make_date(p_year, 10, 1), 0, 0),
    ('Korvapuustipunnerrus', '🥐', make_date(p_year, 10, 4), 0, 0),
    ('Pieleen meni', '💡', make_date(p_year, 10, 13), 0, 0),
    ('Ykkösnosto', '☝️', make_date(p_year, 11, 11), 0, 0)
  ) as d (name, emoji, day, before, after);
end;
$$;
