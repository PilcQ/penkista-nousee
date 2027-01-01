# Penkistä Nousee

Penkkipunnerruksen treenipäiväkirja selaimeen. Kirjaa paino ja toistot, niin sovellus laskee arvioidun maksimin (1RM eli paino, jonka jaksaisi arviolta nostaa kerran) ja piirtää kehityskäyrän.

**Sovellus:** https://pilcq.github.io/penkista-nousee/

<img src="kuvat/treenit.png" width="300" alt="Treenit-välilehti: arvioitu maksimi nyt 105,2 kg ja tavoite 120 kg, viikon, kuukauden ja vuoden nostetut kilot sekä huollot ja aerobiset, seuraava penkkipäivä, tieto kaverin tämän päivän treenistä, muistutus Joulupunnerrus-merkistä, treeniputki ja viimeisimmät omat merkit">
<img src="kuvat/kirjaus.png" width="300" alt="Kirjaa treeni: paino ja toistot isoilla napeilla, lisätyt sarjat ja tallennus">
<img src="kuvat/aloitus.png" width="300" alt="Yksinkertainen näkymä uudelle käyttäjälle: Ensimmäinen treeni ja Näin penkkaat">
<img src="kuvat/nain-penkkaat.png" width="300" alt="Näin penkkaat: tekniikan vaiheet piirroksina, asento, ote ja lasku rinnan keskelle">
<img src="kuvat/ensimmainen-treeni.png" width="300" alt="Ensimmäinen treeni: 30 kg, 8 toistoa ja kysymys, tuntuiko sarja kevyeltä, sopivalta vai liian raskaalta">
<img src="kuvat/kehityskayra.png" width="358" alt="Kehityskäyrä: arvioitu maksimi, raskain nosto, ansaitut merkit ja katkoviivalla ennuste tavoitteeseen">
<img src="kuvat/treenilista.png" width="358" alt="Tallennetut treenit: sarjat, arvio parhaasta sarjasta ja koko treenistä, uudet ennätykset ja ansaitut merkit">
<img src="kuvat/ennatykset.png" width="358" alt="Ennätykset: arvioitu maksimi, arvio koko treenistä ja raskain nosto päivineen">
<img src="kuvat/merkit.png" width="358" alt="Omat merkit: painot, kehitys, treeniputket, nostetut kilot, välipäivän huollot, aerobinen, kaverit, vahvistukset, yhteiset treenipäivät, Aamuvirkku, Penkkisynttärit, Sisupussi, juhlapyhät ja teemapäivät. Numero merkin kulmassa kertoo kerrat.">
<img src="kuvat/merkin-selitys.png" width="358" alt="Vappupumppi-merkin selitys: mitä vappu tarkoittaa, miten merkin saa ja seuraava mahdollisuus">
<img src="kuvat/vertailu.png" width="358" alt="Vertailu muihin nostajiin: arvioitu maksimi 108 kg on enemmän kuin noin 90 prosentilla samanpainoisista salikävijöistä. Lähde: GymStreak 2026, CC BY 4.0">
<img src="kuvat/yhteenveto.png" width="358" alt="Profiilin Yhteenveto: maksimit, nostetut kilot, treenit, välipäivän huollot, aerobiset, taso, ansaitut merkit ja painike Jaa yhteenveto kuvana">
<img src="kuvat/yhteenvetokortti.png" width="290" alt="Jaettava yhteenveto: 9 108 kg nostettu penkistä, tulokset, treenien määrät ja 17 merkkiä">
<img src="kuvat/hall-of-fame.png" width="358" alt="Hall of Fame: valinta Raskain nosto tai Arvioitu maksimi ja Kaverit-lista, jossa ovat nostot, arviot, vahvistukset ja merkit">
<img src="kuvat/kaverihaku.png" width="358" alt="Etsi tuttuja: haku lempinimellä ja painike Lisää kaveriksi">
<img src="kuvat/kaveripyynto.png" width="358" alt="Kaveripyyntö: tervehdys, sama sali, tulokset, merkit ja painikkeet Hyväksy, Hylkää ja Estä">
<img src="kuvat/kaverit.png" width="358" alt="Kaverit-välilehti: kolmen esimerkkikaverin viimeisin treenipäivä, tulokset ja tsemppinapit Kova!, Vahva! ja Hienoa!">
<img src="kuvat/ennatyskortti.png" width="290" alt="Jaettava ennätyskortti: uusi ennätys 95 kg">
<img src="kuvat/valipaivan-huolto.png" width="700" alt="Välipäivän huolto: kolme vuorottelevaa ohjelmaa, joissa on kolme kevyttä liikettä ja vapaaehtoinen rintalihaksen venytys piirroksineen">

Kuvissa on esimerkkitietoja.

## Ominaisuudet

- Arvioitu maksimi Epleyn kaavalla: `paino × (1 + toistot / 30)`. Yhdellä toistolla se on nostettu paino.
- Koko treenistä arvioitu maksimi treenilistassa ja uusimman treenin tuloksessa Hall of Famessa sekä paras niistä Ennätykset-kortissa: karkea arvio, joka huomioi aiempien sarjojen väsymyksen. Se on oma likiarvo eikä tutkittu kaava. Laskussa ovat sarjat raskaimpaan painoon asti, tauoksi oletetaan 3 minuuttia, ja korjaus on enintään 10 %. Ennätysmerkinnät, ennuste, vertailut, Hall of Fame ja muut merkit kuin Sisupussi käyttävät vain parasta sarjaa.
- Uudelta käyttäjältä kysytään ensimmäisellä avauksella, haluaako hän yksinkertaisen näkymän vai kaiken näkyviin. Yksinkertaisessa näkyvät seuraava treeni, kirjaus ja kehitys. Neljän viikon päästä ensimmäisestä treenistä sovellus kysyy, näytetäänkö loputkin, eikä vaihda näkymää itse. Kaverit-välilehti näkyy aina, jos käyttäjällä on tili tai kaverin kutsu. Valinta on laitekohtainen ja vaihdettavissa Profiilin kohdasta Näkymä. Käyttäjältä, jolla on jo treenejä, ei kysytä mitään.
- Ensimmäinen treeni: ohjattu aloituspainon haku. Tehdään 8 toistoa pelkällä tangolla (20, 15 tai 10 kg) ja lisätään 5 kg, 40 kilosta alkaen 10 kg, kunnes sarjan jälkeen jaksaisi vielä 2–3 toistoa. Sitten tehdään vielä 2 sarjaa samalla painolla. Seuraavat ehdotukset jatkavat tästä painosta: 3 × 8 toistoa, ja 2,5 kg lisää hyvältä tuntuneen treenin jälkeen. Yli 18-vuotias siirtyy tavalliseen treeniehdotukseen 12 treenipäivän jälkeen.
- Näin penkkaat: tekniikan neljä vaihetta piirroksina, tavallisimmat virheet, turvallinen penkkaus yksin ja mitä tehdä, jos tanko jää rinnalle. Ohje aukeaa Profiilista ja kirjauslomakkeelta, ja ennestään treenanneille siitä kertoo kerran etusivun kortti. Lähteet ovat `technique.js`-tiedostossa.
- **Kirjaa treeni** aukeaa alapalkin plus-napista miltä välilehdeltä tahansa. Painon ja toistojen napit toistavat, kun niitä pitää pohjassa, ja luvun voi myös kirjoittaa.
- Välilehdet: **Treenit** (arvioitu maksimi nyt, seuraava penkkipäivä, viimeisimmät treenit), **Kehitys** (käyrä, treenitiheys, kaikki treenit, ennätykset), **Hall of Fame** ja **Kaverit**. Profiili aukeaa oikean yläkulman kirjaimesta.
- Kirjaus parhaana sarjana tai treenin kaikkina sarjoina. Keskeneräinen treeni säilyy, vaikka sivu suljetaan.
- Nostetut kilot yhteensä (toistot × paino) jokaisessa tallennetussa treenissä ja kertyvänä summana lomakkeen alareunassa.
- Kortti pääkortin alla Treenit-välilehdellä: nostetut kilot, välipäivän huollot ja aerobiset kuluvalta kalenteriviikolta, kuukaudelta ja vuodelta. Huollot ja aerobiset näkyvät ensimmäisestä merkinnästä alkaen. "Kova väite" ei ole mukana kiloissa.
- Tallennetun treenin voi muokata (sarjat, päivä, fiilis, muistiinpano ja muut liikkeet) tai poistaa. Molemmat voi perua heti ilmoituksesta.
- Oma ennätys ja kehityskäyrä sekä arvioidulle maksimille että raskaimmalle oikeasti nostetulle painolle. Raskaimmasta nostosta näytetään sarja, jossa oli eniten toistoja, ja enemmän toistoja samalla painolla on uusi toistoennätys. Treenilistassa ja avatussa treenissä näkyy, jos treeni oli tekohetkellään ennätys.
- Treenitiheys kirjauksista: keskiarvo viimeisiltä 4 viikolta ja treenipäivät viikoittain. Sovellus muistuttaa avattaessa, kun edellisestä treenistä on yli viikko, ja painokkaammin 3 viikon jälkeen.
- Ehdotus seuraavaksi penkkipäiväksi: yksi lepopäivä edellisen treenin jälkeen, tai kaksi, jos teit ennätyksen, nostit vähintään 20 % tavallista enemmän kiloja, fiilis oli Väsynyt tai Ei kulkenut, teit myös muita rinta- tai olkapääliikkeitä tai 7 päivään tulisi muuten yli 3 treeniä. Säännöt ja lähteet ovat `rest.js`-tiedostossa.
- Treeniehdotus penkkipäivän kortissa: 3 × 5 toistoa 80 prosentilla viimeisten 6 viikon parhaasta arvioidusta maksimista. Alle 18-vuotiaalle, tai jos ikää ei ole annettu, 3 × 8 toistoa 70 prosentilla. Paino nousee 2,5 kg, kun edellinen treeni tuntui hyvältä, ja kevenee noin 10 % väsyneen treenin tai yli 3 viikon tauon jälkeen. Lopuksi ehdotetaan loppusarjaa puolella painolla niin monta toistoa kuin jaksaa, paitsi kevennetyssä treenissä. Tarvitaan vähintään 3 treenipäivää 6 viikon sisällä. Säännöt ja lähteet ovat `workout.js`-tiedostossa.
- Välipäivän huolto: noin 5 minuutin kevyet liikkeet lepopäivälle. Kolme ohjelmaa vuorottelee, ja ohjelma vaihtuu, kun huollon merkitsee tehdyksi: 1) kuminauhan veto erilleen, lapapunnerrus ja rintarangan avaus, 2) kuminauhan veto kasvoja kohti, seinäliuku ja kissa–lehmä, 3) kuminauhasoutu, Y-nosto vatsallaan ja rintarangan ojennus. Lopussa on vapaaehtoinen rintalihaksen venytys. Rivi näkyy penkkipäivän kortissa treenittöminä päivinä viikon ajan edellisestä treenistä. Tehdyt huollot tallentuvat kuten treenit ja siirtyvät kirjautuneena laitteiden välillä. Ne eivät vaikuta treeniputkeen. Rivin saa pois Profiilista kohdasta Lepopäivät. Perustelut ja lähteet ovat `care.js`-tiedostossa.
- Levyt ja lämmittely: kuva tangon päähän tulevista levyistä ja lämmittelysarjat lomakkeella valittuun painoon. Tangon paino on 20, 15 tai 10 kg.
- Lepoajastin (2 min, +30 s): oletuksena pois päältä. Kun se on valittu, se käynnistyy, kun treeniin lisää sarjan. Ajastimessa ei ole ääntä.
- Treeniputki 🔥: peräkkäiset kalenteriviikot, joilla on vähintään yksi treeni. Lepopäivät eivät katkaise putkea, ja kesken olevalla viikolla on aikaa sunnuntaihin.
- Merkit: 40, 60, 80, 100, 120 ja 140 kg, oma paino, kehitys, treeniputki ja nostetut kilot. Painomerkin saa myös arvioidulla maksimilla. Merkit lasketaan treeneistä, ja uusi merkki juhlitaan tallennettaessa. Ansaitut merkit näkyvät myös kehityskäyrällä sen treenin kohdalla, josta ne tulivat, sekä treenilistassa ja avatussa treenissä. Rajat ovat `badges.js`-tiedostossa.
- Merkit nostetuista kiloista: 🚗 Auton verran (1 500 kg), 🐘 Norsun verran (5 000 kg) ja 🐋 Valaan verran (30 000 kg) kerran kalenterikvartaalissa. Niiden kilot alkavat alusta 1.1., 1.4., 1.7. ja 1.10. 🚛 Rekan verran tulee aina, kun kaikista kiloista täyttyy uusi 76 000 kg, eivätkä sen kilot nollaudu. Merkin alla näkyy, milloin tai montako kiloa myöhemmin sen voi saada uudelleen. Ennen sääntöä 25.12.2026 mennessä ansaitut auto ja norsu säilyvät.
- Merkin selitys Hall of Famessa: mitä merkki tai sen päivä tarkoittaa, miten merkin saa, oma tilanne ja kilomerkeissä, juhlapyhissä ja teemapäivissä seuraava mahdollisuus. Tietokoneella selitys aukeaa osoittimella tai klikkaamalla, puhelimessa napauttamalla ja näppäimistöllä Enterillä. Esc sulkee sen.
- Merkit-ruutu Treenit-välilehdellä näyttää kolme viimeisintä omaa merkkiä (pienellä näytöllä yhden tai kaksi). Ne ponnahtavat esiin kerran, kun sovelluksen avaa. Uusi merkki hehkuu, kunnes merkit on katsottu Hall of Fame -välilehdellä. Jos merkkejä ei vielä ole, seuraava merkki näkyy haaleana. Liikettä ei ole, jos puhelimessa on valittu liikkeen vähennys.
- Profiilin Yhteenveto: maksimit, nostetut kilot tässä kuussa ja yhteensä, treenien, välipäivän huoltojen ja aerobisten määrät, taso ja kaikki ansaitut merkit pieninä, uusin ensin. Napautus vie Hall of Fame -välilehdelle, jossa merkeillä on selitykset.
- Juokseva numero merkin kulmassa kertoo, montako kertaa merkin on saanut. Kehitys +10 % ja +25 % lasketaan aina siitä tuloksesta, jolla merkki viimeksi tuli. Putkimerkki tulee uudelleen, kun samaan putkeen kertyy yhtä monta viikkoa lisää: 12 viikon putki tuo 4 viikon merkin kolmesti ja 12 viikon merkin kerran. Katkennut putki alkaa alusta, mutta ansaitut merkit säilyvät.
- Aerobinen 20 min: välipäivän huollon ikkunassa voi merkitä tehdyksi myös aerobisen, yhden päivässä. Lajit: kävely, koiran ulkoilutus, juoksu, pyöräily, maastopyöräily, uinti, hiihto, laskettelu, suunnistus, seinäkiipeily, trampoliini, lumityöt ja muu. Se on vapaaehtoinen, eikä se kerrytä huoltomerkkejä tai treeniputkea. Merkintä siirtyy kirjautuneena laitteiden välillä.
- Merkit välipäivän huollosta: 🔧 ensimmäinen huolto, 🧰 2 huoltoa samalla kalenteriviikolla ja 🛡️ 8 huoltoa samassa kalenterikuukaudessa. Viikko- ja kuukausimerkin saa kerran viikossa ja kuukaudessa, ja niissä on sama juokseva numero.
- Merkit aerobisesta samoilla rajoilla: 👟 ensimmäinen, 🚴 2 viikossa ja ❤️‍🔥 8 kuukaudessa.
- Merkki 🐦 Aamuvirkku jokaisesta päivästä, jona penkkitreeni on aloitettu ennen klo 10, ja numero kertoo kerrat. Klo 4–10 tallennettu treeni tuo merkin itsestään. Klo 10–12 tallennettaessa sovellus kysyy "Aloititko ennen klo 10?". Toiselle päivälle kirjattu treeni ei tuo merkkiä, eivätkä huolto ja aerobinen kerrytä sitä. Kehityskäyrällä näkyy vain ensimmäinen kerta.
- Merkit juhlapyhistä: 🎆 Uuden vuoden startti (30.12.–3.1.), 🐣 Pääsiäismuna (pääsiäissunnuntai ja 2 päivää ennen ja jälkeen), 🎈 Vappupumppi (29.4.–2.5.), 🌞 Juhannusnosto (juhannuspäivä ja 2 päivää ennen sitä), 🇫🇮 Itsenäinen suoritus (4.–8.12.) ja 🎅 Joulupunnerrus (23.–27.12.). Merkin saa yhdestä penkkitreenistä juhlan aikaan. Kustakin juhlasta saa yhden merkin vuodessa, ja numero kertoo kerrat. Huolto ja aerobinen eivät kerrytä näitä. Juhlan aikana penkkipäivän kortissa on rivi merkistä, jota ei ole vielä saatu.
  Saadun merkin alla on juhlan oma päivä, esimerkiksi 6.12., ja treenin päivä on merkin selityksessä.
- Merkit teemapäivistä: 🧁 Runebergin torttu (5.2.), 💙 Saamelaisten kansallispäivä (6.2.), 💝 Sydämellinen nosto (14.2.), 🔨 Sammon takoja (28.2.), 🤡 Ei aprillipila (1.4.), 🌌 Voiman päivä (4.5.), 🍫 Suklaalevyt (suklaapäivä 7.7.), ☕ Kahvipumppi (kahvipäivä 1.10.), 🥐 Korvapuustipunnerrus (korvapuustipäivä 4.10.), 💡 Pieleen meni (epäonnistumisen päivä 13.10.) ja ☝️ Ykkösnosto (sinkkujen päivä 11.11.). Säännöt ovat samat kuin juhlapyhissä, mutta treenin pitää olla juuri oikeana päivänä. Muistutus näkyy edellisenä päivänä ja päivänä itsenään, paitsi jos sovellus suosittelee silloin lepoa.
- Merkki 🔋 Sisupussi, kun koko treenistä arvioitu maksimi on vähintään 5 % suurempi kuin parhaasta sarjasta arvioitu, eli nostaa kovaa vielä väsyneenä. Parhaan sarjan arvion pitää olla vähintään 95 % aiempien treenipäivien parhaasta, joten kevyt treeni tai ensimmäinen treenipäivä ei riitä. Treenistä pitää kirjata kaikki sarjat. Merkin voi saada kerran kalenterikvartaalissa, jottei se houkuttele väsyttämään itseään joka treenissä.
- Merkki 🎂 Penkkisynttärit, kun sovelluksen käytön aloittamisesta on täynnä vuosi, ja siitä eteenpäin joka vuosi. Merkin saa penkkitreenistä, jonka tekee synttäripäivänä tai kuutena seuraavana päivänä. Jos viikko menee ohi, seuraava mahdollisuus on vuoden päästä. Vuosi lasketaan päivästä, jolloin ensimmäinen tallessa oleva treeni kirjattiin, joten jälkikäteen lisätyt vanhat treenit eivät aikaista sitä. Numero kertoo vuodet, myös jos jokin vuosi on jäänyt väliin. Synttäriviikolla penkkipäivän kortissa on muistutus, kunnes merkki on saatu. Juhlaikkunassa on yhteenveto treeneistä, kiloista, kehityksestä, välipäivän huolloista ja aerobisista, ja sen voi jakaa kuvana.
- Merkit tapahtumista kirjautuneelle: 1, 5 ja 10 kaveria, vahvistettu tulos, vahvistanut tuloksen ja kaverihaasteen voittaja. Palvelin myöntää ne, ja ne säilyvät, vaikka kaveri poistuisi. Vahvistus- ja voittajamerkeissä on sama juokseva numero.
- Merkit yhteisistä treenipäivistä kirjautuneelle: ✌️ Penkkipari (sinä ja kaveri), 🔱 Kolmen kopla (sinä ja 2 kaveria) ja 🍀 Nelinveto (sinä ja vähintään 3 kaveria). Merkin saavat kaikki, joiden penkkitreeni on kirjattu samalle päivälle, myös ensimmäisenä treenannut. Paikalla ei ole väliä. Päivästä tulee yksi merkki suurimman porukan mukaan, ja numero kertoo kerrat. Treeni on kirjattava viimeistään seuraavana päivänä, ja ilman verkkoa kirjatun pitää päästä tilille viikon sisällä.
- Rivi "✌️ Kaverisi on jo treenannut tänään" penkkipäivän kortissa, jos itse ei ole vielä treenannut eikä sovellus suosittele lepoa. Kavereista kerrotaan vain määrä. Profiilin valinta "Laske minut mukaan yhteistreeneihin" on valmiiksi päällä.
- Saman noston voi vahvistaa usea kaveri. Merkintä "Vahvistettu ✓ ×3" kertoo vahvistajien määrän.
- Jaettava ennätyskortti: uudesta ennätyksestä saa kuvan (1080 × 1920) esimerkiksi Instagramiin, Snapchatiin tai WhatsAppiin. Kuvassa on raskain nosto tai arvioitu maksimi ja valittu ulkoasu, ja nimi vain, jos käyttäjä valitsee sen. Kuva tehdään laitteessa. "Kova väite" ei kelpaa kuvaan.
- Jaettava yhteenveto: Profiilin Yhteenveto-kortin painikkeesta saa kuvan, jossa ovat kaikki nostetut kilot, raskain nosto, arvioitu maksimi, treenien, huoltojen ja aerobisten määrät, pisin treeniputki ja ansaitut merkit. Oman painon merkki jää pois, koska siitä voisi päätellä painon. Nollat ja "Kova väite" jäävät pois, ja nimi näkyy vain, jos käyttäjä valitsee sen.
- Penkkivuosi: jaettava kuva vuoden kiloista, treeneistä kuukausittain, treeniputkesta, raskaimmasta nostosta ja kehityksestä. Kortti näkyy Treenit-välilehdellä 27.12.–15.1. Vasta aloittanut saa oman version, jossa on tanko ja lähtötaso seuraavaan vuoteen. Rajat ovat `year.js`-tiedostossa.
- Varmistajamuistutus lomakkeella, kun paino on vähintään 90 % tämänhetkisestä arvioidusta maksimista. Nuorella on sen tilalla muistutus aikuisesta valvojasta.
- Lepomuistutus, kun treenipäiviä on 3 peräkkäin. Se poistuu yhden lepopäivän jälkeen. Penkin voima palautuu yleensä [1–2 päivässä](https://pubmed.ncbi.nlm.nih.gov/20625191/) ja lihasarkuus [2–3 päivässä](https://pubmed.ncbi.nlm.nih.gov/30779596/).
- Arvioitu maksimi nyt: viimeisten 6 viikon treeneistä kunkin viikon paras sarja. Tuorein painaa eniten (paino puolittuu kahdessa viikossa), ja yli 10 toiston sarja painaa puolet, koska [arvio on pitkissä sarjoissa epätarkempi](https://www.unm.edu/~rrobergs/478RMStrengthPrediction.pdf). Tarvitaan vähintään 3 treenipäivää.
- Tavoite-ennuste: suunta viimeisten 12 viikon ajalta ja arvio, milloin maksimitavoite täyttyy. Ennustetta ei anneta, jos suunta on tasainen, laskeva tai epäselvä.
- Ennätysmerkki, tavoite ja taso. Taso nousee 20 kg:n välein: 60 kg on taso 2, 80 kg taso 3.
- Vertailu kisanostajiin sukupuolen, iän ja oman painon mukaan, valittavana kansainväliset tai suomalaiset. Tiedot ovat vapaaehtoisia eivätkä muuta maksimin laskentaa. Kansainväliset luvut: [van den Hoek ym. 2024](https://pubmed.ncbi.nlm.nih.gov/39060209/), taulukkona [Fitness Norms](https://fitnessnorms.com/strength/bench-press/).
- Suomalaisten kisanostajien luvut (4 000 nostajaa, 12–79-vuotiaat) on laskettu [OpenPowerliftingin](https://www.openpowerlifting.org/) vapaasta datasta. Päivitys: `tools/suomalaiset-kisanostajat.py`.
- Vertailu salikävijöihin oman painon mukaan (18–64-vuotiaat): [GymStreak 2026](https://www.gymstreak.com/research/strength-standards), CC BY 4.0, noin 12 000 treenisovelluksen käyttäjää. Luvut on arvioitu kirjatuista sarjoista samalla kaavalla kuin tässä sovelluksessa.
- Vertailu mitattuihin nostajiin aloittelijasta huippuun (16–64-vuotiaat): [Isenmann ym. 2026](https://doi.org/10.1038/s41598-026-60646-z), CC BY 4.0, luvut kerrottu omalla painolla.
- Ei treenaavien keskitaso (18–40-vuotiaat) on laskettu viiden pienen tutkimuksen aloitusmittauksista: [1](https://pmc.ncbi.nlm.nih.gov/articles/PMC6413571), [2](https://pmc.ncbi.nlm.nih.gov/articles/PMC11170668/), [3](https://pmc.ncbi.nlm.nih.gov/articles/PMC9107721/), [4](https://www.mdpi.com/2411-5142/3/4/50), [5](https://www.sciencedirect.com/science/article/abs/pii/S1360859214002058).
- Vertailu suomalaisiin (pojat 12 ja tytöt 13 vuodesta alkaen, yläraja 64): laskennallinen arvio siitä, kuinka moni samanikäinen nostaa vähemmän. Nuorilla arvio on karkea, eikä keskitasoa pienempää lukua näytetä. Oletukset ja lähteet ovat `population.js`-tiedoston alussa. Sama arvio on tiiviinä Kehitys-välilehdellä, ja sieltä pääsee kaikkiin vertailuihin.
- Kirjautuneen käyttäjän treenit ja omat tiedot synkronoituvat kaikille hänen laitteilleen.
- Toimii ilman verkkoa ensimmäisen avauksen jälkeen. Kavereista näkyvät silloin viimeksi haetut tiedot, ja treenit lähtevät tilille, kun yhteys palaa.
- Ilmoitukset puhelimeen ja tietokoneelle, myös kun sovellus on kiinni: Penkkivuosi 27.12., venynyt treenitauko, kaverin tsemppi, vahvistuspyyntö tai kaveripyyntö ja huominen merkkipäivä. Kaikki ovat valmiiksi päällä, ja ne voi valita Profiilissa. Kavereiden viestien lisäksi enintään yksi päivässä. Vaatii tilin ja laitteen luvan, iPhonessa myös sovelluksen tallentamisen aloitusnäytölle (iOS 16.4 tai uudempi).
- Varmuuskopion lataus ja palautus JSON-tiedostona.
- Treenihistorian lähetys: **Lähetä treenihistoria** Kehitys-välilehdellä ja Profiilissa kokoaa kaikki treenit, huollot ja aerobiset tekstiksi. Viesti avautuu omaan sähköpostisovellukseen tai laitteen jakovalikkoon, joten se ei kulje sovelluksen palvelimen kautta. Fiilikset ja muistiinpanot voi jättää pois. Jos historia ei mahdu sähköpostilinkkiin, puhelin ohjaa jakovalikkoon ja tietokone kopioi tekstin liitettäväksi.
- Treenifiilis (🤩 😊 😐 😴 😖) ja lyhyt muistiinpano tallennuksen yhteydessä. Molemmat ovat vapaaehtoisia ja näkyvät treenilistassa ja kehityskäyrän pisteissä.
- Kaveri voi vahvistaa raskaimman noston tai valita "En vahvista". Nostaja näkee, ettei joku vahvistanut, muttei kuka. Toinen kaveri voi silti vahvistaa, ja uusi raskain nosto kysytään uudelleen.
- Nostaja voi valita, keiltä kavereilta vahvistusta pyydetään. Ilman valintaa pyyntö menee kaikille. Kaverit-välilehden punainen numero kertoo odottavat pyynnöt.
- "Onko tämä varmasti oikein?" epätavallisen kovasta tuloksesta tallennettaessa ja kaverin nostoa vahvistettaessa.
- "Kova väite 🤔": jos arvioitu maksimi ylittää raakapenkin maailmanennätyksen yli 10 prosentilla, tulos näkyy vain nostajalle itselleen. Muille näytetään paras mahdollinen tulos. Raja tarkentuu sukupuolen ja oman painon mukaan, jos ne on annettu, ja yleisraja on myös tietokannassa.
- Hall of Fame kavereista, jossa näkyy, onko nosto vahvistettu, ja toinen kaikista käyttäjistä, jossa on vain kaverin vahvistamia nostoja. Listojen yläpuolella valitaan, verrataanko raskainta nostoa vai arvioitua maksimia, ja toinen luku on pienellä alla. Oletus on raskain nosto, ja valinta muistetaan laitteella. Arvioiden listalla ovat vain ne, jotka näyttävät arvionsa, ja kaikkien käyttäjien listalla lisäksi vain ne, joiden noston kaveri on vahvistanut. Arviota ei voi vahvistaa. Nimen alla on kolme merkkiä ja niiden määrä: napautus avaa kaikki. Tiedot, joita nostaja ei näytä, puuttuvat riviltä.
- Kuukauden kaverihaaste: eniten prosentteina kehittynyt voittaa. Arvioitua maksimia verrataan edellisten 3 kuukauden parhaaseen, ja kehitys on enintään 30 %. Myös edellisen kuukauden voittaja näkyy. Kehitys näkyy vain kavereille, jotka saavat nähdä arvioidun maksimin.
- Tsempit 🔥 Kova!, 💪 Vahva! ja 👏 Hienoa! kaverin raskaimmalle nostolle. Saaja näkee ne Kaverit-välilehden yläreunassa ja ilmoituksena.
- Sovelluksen tallennus puhelimen aloitusnäytölle: kortti Treenit-välilehdellä ensimmäisen treenin jälkeen ja rivi Profiilissa. Androidissa painike avaa asennuksen, jos selain tarjoaa sen, muuten ohjeen. iPhonessa näytetään ohje. Tallennetulla sovelluksella on iPhonessa oma muisti, joten selaimessa kirjatut treenit pitää siirtää siihen.
- Kolme ulkoasua: Kirkas (oletus), Neonyö ja Raakarauta. Valinta on Profiilissa ja koskee vain kyseistä laitetta.
- Jokaisen välilehden lopussa linkit: [Kulppa Labs](https://www.kulppalabs.fi/), [made by PilcQ](https://www.kulppalabs.fi/info/) ja [Buy Me a Coffee](https://buymeacoffee.com/pilcq).
- Tuttujen haku lempinimellä Kaverit-välilehdellä ja kaveripyyntö valmiilla tervehdyksellä. Pyynnön voi lähettää myös Hall of Famen kaikkien käyttäjien listalta. Löydettävissä ovat vain ne, jotka ovat sallineet sen. Saaja näkee pyynnössä lähettäjän tulokset ja merkit, jos ne on sallittu kavereille, ja valitsee Hyväksy, Hylkää tai Estä.
- Sali profiilissa on vapaaehtoinen, ja sen voi näyttää kavereille. Vaihtoehtona on Treenaan kotona.
- DEMO-kaverit näyttävät mallia, kunnes käyttäjä saa ensimmäisen oikean kaverin.

## Julkaisu GitHub Pagesiin

1. Varmista, että repositorio on julkinen: **Settings → General → Danger Zone → Change visibility**. Ilmaisella GitHub-tilillä Pages toimii vain julkisista repositorioista.
2. Avaa **Settings → Pages**.
3. Valitse Source-kohtaan **Deploy from a branch**, haaraksi **main** ja kansioksi **/ (root)**. Paina **Save**.
4. Sivu on hetken kuluttua osoitteessa https://pilcq.github.io/penkista-nousee/.

Jokainen muutos `main`-haaraan päivittää sivun automaattisesti. Build-vaihetta ei ole.

Auki jäänyt sovellus vaihtaa uuteen versioon itse, kun siihen palataan (`update.js`). Uuden version tunnistaa tiedostojen v-numeroista, joten kasvata muuttuneen tiedoston numeroa `index.html`:ssä. Jos muutat vain `index.html`:ää, kasvata `update.js`:n numeroa. Päivitys odottaa, jos treeni on kesken, ikkuna on auki tai jokin syöte on tallentamatta.

## Tietojen säilyminen

Ilman kirjautumista treenit ovat vain sen selaimen `localStorage`-muistissa, jossa ne on kirjattu.

Kirjautuneena treenit, välipäivän huollot ja aerobiset, fiilikset, muistiinpanot, nimi, tavoite, sukupuoli, syntymävuosi ja paino tallentuvat myös tilille. Laite lähettää omat muutoksensa heti ja hakee muiden laitteiden muutokset, kun sovellus avataan tai siihen palataan. Ilman verkkoa kirjatut treenit lähtevät myöhemmin.

- Treenit yhdistetään tunnisteen mukaan. Poisto voittaa aina, joten poistettu treeni ei palaa toiselta laitteelta.
- Tilillä muokattu treeni on uusi treeni, joka korvaa vanhan. Jos samaa treeniä muokataan kahdella laitteella ilman verkkoa, ensin perille ehtinyt muutos jää voimaan.
- Omista tiedoista jokaisen kentän uusin muutos voittaa. Tyhjä kenttä ei korvaa toisella laitteella täytettyä.
- Laitteella ennestään olevat treenit liitetään tiliin vasta, kun käyttäjä vahvistaa ne omikseen. Uloskirjautuminen piilottaa tilin treenit, joten saman selaimen käyttäjien treenit eivät sekoitu.

Ilman tiliä: iPhonen Safari voi poistaa sivuston tiedot, jos sivulla ei käydä viikkoon. Lisää sovellus Koti-valikkoon (**Jaa → Lisää Koti-valikkoon**) ennen ensimmäistä kirjausta ja käytä sitä sieltä. Lataa lisäksi varmuuskopio Profiili-välilehdeltä silloin tällöin.

## Tiedostot

| Tiedosto | Sisältö |
|---|---|
| `index.html` | Sivun rakenne, Tailwind-luokat ja kirjastojen lataus |
| `sw.js` | Käyttö ilman verkkoa. Tiedostoluettelo luetaan `index.html`:stä |
| `vendor/` | Kirjastot ja fontit lisensseineen. Versio on tiedoston nimessä |
| `social.js` | Tilit, kutsulinkit ja kaverit |
| `update.js` | Auki jääneen sovelluksen päivitys, säädettävät arvot tiedoston alussa |
| `users.js` | Käyttäjämäärä sivun alareunassa |
| `tietosuoja.html` | Tietosuojaseloste |
| `style.css` | Komponenttien tyylit |
| `themes.css` | Ulkoasujen Neonyö ja Raakarauta värit, fontit ja koristeet. Kirkkaan arvot ovat `style.css`:n alussa |
| `theme.js` | Ulkoasun valinta ja muistaminen, testit: `node --test` |
| `sync.js` | Treenien ja omien tietojen yhdistäminen laitteen ja tilin välillä |
| `population.js` | Suomalaisvertailun arvio, oletukset ja lähteet tiedoston alussa |
| `unusual.js` | Milloin tulos on epätavallisen kova tai mahdoton, rajat ja lähteet tiedoston alussa |
| `rest.js` | Lepopäivät ennen seuraavaa penkkipäivää, säädettävät arvot tiedoston alussa |
| `workout.js` | Treeniehdotuksen, lämmittelysarjojen ja levyjen laskenta, säädettävät arvot tiedoston alussa |
| `records.js` | Raskaimman noston ennätys ja treenien ennätysmerkinnät, testit: `node --test` |
| `periods.js` | Nostetut kilot -kortin viikon, kuukauden ja vuoden summat |
| `guide.js` | Treeniehdotuksen ja levyjen ikkuna sekä lepoajastin |
| `beginner.js` | Ensimmäisen treenin ikkuna, aloituskysymys ja yksinkertainen näkymä |
| `technique.js` | Näin penkkaat -ohje, piirrokset ja lähteet |
| `care.js` | Välipäivän huollon liikkeet, piirrokset ja ikkuna |
| `history.js` | Treenihistorian teksti ja lähetysikkuna |
| `badges.js` | Treeniputki, merkit ja varmistajamuistutuksen raja |
| `badge-info.js` | Merkkien selitykset, päivien lähteet tiedoston alussa |
| `card.js` | Jaettavien kuvien pohja, ennätyskortti ja jakaminen |
| `birthday.js` | Penkkisynttärit: yhteenvedon luvut, tekstit ja kuvan sisältö. Synttäriviikon säännöt ovat `badges.js`:ssä |
| `summary.js` | Jaettava yhteenveto: luvut, tekstit ja kuvan sisältö |
| `year.js` | Penkkivuosi: vuoden luvut, tekstit ja kuvan sisältö |
| `challenge.js` | Kuukauden kaverihaasteen laskenta, säädettävät arvot tiedoston alussa |
| `trend.js` | Tämänhetkisen arvioidun maksimin ja ennusteen laskenta, säädettävät arvot tiedoston alussa |
| `fatigue.js` | Koko treenistä arvioitu maksimi, säädettävät arvot ja lähteet tiedoston alussa |
| `tests/` | Laskennan testit: `node --test` |
| `app.js` | Laskenta, tallennus ja näkymät |
| `install.js` | Sovelluksen tallennus aloitusnäytölle, testit: `node --test` |
| `manifest.webmanifest`, `icons/` | Tallennetun sovelluksen nimi, värit ja kuvakkeet |
| `feeling.js` | Treenifiilikset ja muistiinpanon käsittely, testit: `node --test` |

Kirjastot: Tailwind CSS, Chart.js, Lucide sekä fontit Inter, Chakra Petch, Roboto Condensed ja Saira Stencil One. Suomen lippu on oma piirros fonttina (`vendor/fontit/suomen-lippu.py`), koska Windowsissa ei ole lippuemojeja. Ne ovat kansiossa `vendor/`, joten sivu ei hae kirjastoja eikä fontteja ulkopuolelta. Kirjaston päivitys: lisää uusi tiedosto uudella versionumerolla, vaihda nimi `index.html`:ään ja poista vanha. Paikallinen kokeilu: `python3 -m http.server` ja selaimeen `http://localhost:8000`.

## Tilit ja kaverit

Kirjautuminen on vapaaehtoinen. Kirjautunut käyttäjä voi jakaa kutsulinkin, ja linkin kautta liittyvästä tulee kaveri. Vieressä olevalle kaverille voi näyttää kutsulinkin QR-koodina tai kuusimerkkisen koodin, joka on voimassa 15 minuuttia. Penkkimaksimille, arvioidulle maksimille ja kaupungille valitaan erikseen, näkyykö tieto vain itselle, kavereille vai kaikille. Lempinimi näkyy aina kavereille, ja sen voi näyttää myös kaikille. Merkit voi näyttää kavereille tai kaikille tai pitää omana tietona. Kaikille ne ja arvio näkyvät Hall of Famessa. Ennätyksen päivän ja parannuksen sekä viimeisimmän treenipäivän voi näyttää vain kavereille. Oletuksena kaikki nämä näkyvät kavereille. Maksimitavoitteen voi myös näyttää kavereille, mutta se on piilossa, kunnes käyttäjä itse valitsee sen näkyviin. Treenit ja omat tiedot näkyvät vain käyttäjälle itselleen, mutta kaverit näkevät, montako kaveria on treenannut tänään, ja tavoitteen, jos se on sallittu. Kaverilistassa näkyy kaverin viimeisin penkkitreenin päivä, esimerkiksi "Treenasi eilen", jos hän on sallinut sen.

Haku löytää lempinimen, jonka jokin sana alkaa hakusanalla (vähintään 3 merkkiä, enintään 10 tulosta). Lupa löytämiseen kysytään kerran Kaverit-välilehdellä. Pyyntö on voimassa 30 päivää, ja odottavia pyyntöjä voi olla kerralla 10. Hylkäämisestä tai estosta ei kerrota lähettäjälle: pyyntö näyttää odottavan. Kaveripyynnössä ei näytetä kaupunkia eikä salin nimeä, koska niihin voi kirjoittaa mitä vain. Saaja näkee vain, onko lähettäjä merkinnyt saman salin. Hakija ei näe sitäkään, jottei salia vaihtamalla voi selvittää, missä joku treenaa.

Uudet kaverit, tulokset ja vahvistukset haetaan 5 sekunnin välein, kun sovellus on näkyvissä. Jos näyttöön ei kosketa 2 minuuttiin, väli on 2 minuuttia, ja taustalla ei haeta mitään. Haku on noin 2 kt, joten Supabasen ilmaisversion siirtorajaan (5 Gt/kk) mahtuu arviolta satoja päivittäisiä käyttäjiä. Välit ovat `social.js`:n alussa.

Viimeksi haetut kaverit ja oma profiili tallentuvat laitteelle, ja ne näytetään heti avatessa. Uudet tiedot haetaan taustalla. Jokaisella haulla on aikaraja (15 s), ja epäonnistunut haku yritetään uudelleen 5–60 sekunnin välein. Uusi haku alkaa vasta, kun edellinen on valmis. Uloskirjautuminen poistaa tallennetut kaverit laitteelta.

Koodi on tiedostossa `social.js` ja tietokanta kansiossa `supabase/migrations`. Tietokantana on Supabase-projekti `sveitsi-rinteet-app`, jossa tällä sovelluksella on oma skeema `penkki`. Sovellus käyttää sitä vain `penkki_*`-funktioiden kautta. Kirjautumistili on yhteinen MukiMuistin kanssa: tilin poisto poistaa täältä kaiken, mutta kirjautumistilin vain, jos käyttäjällä ei ole mukeja MukiMuistissa.

Sivun alareunassa näkyy, monellako laitteella sovellusta on käytetty viimeisen 7 päivän aikana (`users.js`). Laite luo satunnaisen tunnisteen ja kirjaa käynnin enintään kerran päivässä. Tunnistetta ei yhdistetä tiliin. Sama ihminen puhelimella ja tietokoneella on kaksi käyttäjää.

### Ilmoitukset

Tietokanta päättää, mitä ilmoitetaan ja kenelle (`supabase/migrations`, `penkki_push`). Ajastus tarkistaa jonon minuutin välein ja kutsuu tarvittaessa Edge Functionia `penkki-push` (`supabase/functions/penkki-push`), joka salaa viestit ja lähettää ne selainten push-palveluille. Sovelluksen puolella ovat `notify.js` ja `sw.js`.

- Kerran päivässä klo 10 alkaen valitaan enintään yksi ilmoitus: Penkkivuosi, merkkipäivä tai treenitauko. Kaverin viesti odottaa 2 minuuttia, jotta perutusta tsempistä tai korjatusta nostosta ei ilmoiteta. Klo 22–8 ei lähetetä mitään.
- Lähettäjän avainpari syntyy palvelimella ensimmäisellä kutsulla, ja yksityinen avain pysyy tietokannassa. Avaimia ei tarvitse asettaa, eikä niitä ole tässä repossa. Jos avainpari vaihtuu, laitteet tilaavat ilmoitukset uudelleen seuraavalla avauksella.
- Käyttöönotto: aja migraatio ja julkaise funktio `penkki-push` asetuksella `verify_jwt = false`. Funktio tunnistaa kutsujan itse.
- Merkkipäivät ovat sekä `badges.js`:ssä että tietokannassa (`penkki.badge_days`). Muuta molempia.

Google-kirjautumisen asetukset:

1. Tee [Google Cloudissa](https://console.cloud.google.com/auth/clients) OAuth-tunniste tyyppiä **Web application**. Lisää kohtaan **Authorized redirect URIs** osoite `https://ucdpjogkfwougtswreta.supabase.co/auth/v1/callback`.
2. Avaa Supabasessa [Sign In / Providers](https://supabase.com/dashboard/project/ucdpjogkfwougtswreta/auth/providers), kytke **Google** päälle ja liitä tunniste (Client ID) ja salaisuus (Client Secret).
3. Lisää [URL Configuration](https://supabase.com/dashboard/project/ucdpjogkfwougtswreta/auth/url-configuration) -sivulla kohtaan **Redirect URLs** osoite `https://pilcq.github.io/penkista-nousee/`.
4. Täytä Googlen kohdassa **Branding** tietosuojaselosteen osoite `https://pilcq.github.io/penkista-nousee/tietosuoja.html`. Kohdan **User support email** osoite näkyy kirjautujille.
5. Julkaise Googlessa sovellus kohdassa **Audience → Publish app**.

Kirjautuminen sähköpostiin tulevalla koodilla on valmiina, mutta pois päältä. Supabasen oma sähköposti lähettää vain projektin tiimille, joten ensin tarvitaan lähetyspalvelu:

1. Lisää lähetyspalvelun tunnukset Supabasen [SMTP-asetuksiin](https://supabase.com/dashboard/project/ucdpjogkfwougtswreta/auth/smtp).
2. Lisää koodi `{{ .Token }}` molempiin [viestipohjiin](https://supabase.com/dashboard/project/ucdpjogkfwougtswreta/auth/templates): **Magic link or OTP** ja **Confirm sign up**. Poista niistä linkki.
3. Vaihda `social.js`-tiedostossa `EMAIL_SIGN_IN` arvoon `true`, kasvata sen v-numeroa `index.html`:ssä ja lisää lähetyspalvelu tietosuojaselosteeseen.

Tilin tekijä vahvistaa olevansa vähintään 13-vuotias. Tietosuojaseloste on tiedostossa `tietosuoja.html`. Päivitä se, jos tallennettavat tiedot muuttuvat.

Tietokannan testit: `psql -v ON_ERROR_STOP=1 -f tests/penkki_accounts.sql` ja sama tiedostolle `tests/penkki_friend_codes.sql`. Vahvistukset testaavat `tests/penkki_confirmations.sql`, `tests/penkki_declines.sql` ja `tests/penkki_asked_friends.sql` ja synkronoinnin `tests/penkki_workouts.sql`. Yhteiset treenipäivät testaa `tests/penkki_joint_training.sql` ja viimeisimmän treenipäivän `tests/penkki_last_day.sql`. Kaverille näkyvän tavoitteen testaa `tests/penkki_goal.sql`. Haun, kaveripyynnöt, estot ja salin testaa `tests/penkki_friend_requests.sql`. Hall of Famen arvion ja merkit testaa `tests/penkki_hof_details.sql`. Käyttäjämäärän testaa `tests/penkki_user_counter.sql` ja ilmoitukset `tests/penkki_push.sql`. Tilin poiston testaa `tests/penkki_delete_account.sql`, ja se tarvitsee myös [MukiMuistin](https://github.com/PilcQ/mukimuisti) migraatiot. Testit peruvat kaikki tekemänsä muutokset.
