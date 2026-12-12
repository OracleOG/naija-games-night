// Builds js/geo.js: continents → countries → capital → states/regions.
// Countries & capitals: the MIT-licensed "countries-list" package (npm i countries-list@3.4.1), limited to the
// 193 UN member states, with fixes below. States/regions: written out by hand for countries where they are
// well known and stable (checked Dec 2026). Run:  node tools/build-geo.js path/to/node_modules/countries-list
// js/geo.js is plain, readable data: you can also edit it directly.
// In lists, "A|B|C" means: show A, but also accept B and C as answers.
const fs = require("fs"), path = require("path");
const dir = process.argv[2] || "node_modules/countries-list";
const C = JSON.parse(fs.readFileSync(path.join(dir, "countries.min.json"), "utf8"));
const NOT_UN = "AC TA AS AI AQ AW AX BL BM BQ BV CC CK CW CX EH FK FO GF GG GI GL GP GS GU HK HM IM IO JE KY MF MO MP MQ MS NC NF NU PF PM PN PR PS RE SH SJ SX TC TF TK TW UM VA VG VI WF XK YT".split(" ");
const CONT = [["AF", "Africa"], ["EU", "Europe"], ["AS", "Asia"], ["NA", "North America"], ["SA", "South America"], ["OC", "Oceania"]];
const MOVE = { RU: "EU", TL: "AS" };                      // Russia's capital is in Europe; Timor-Leste is in Asia
const ALSO = { RU: ["AS"], TR: ["EU"], KZ: ["EU"], GE: ["EU"], AM: ["EU"], AZ: ["EU"], CY: ["AS"], EG: ["AS"] }; // also accepted for that continent
const SKIP = ["IL"];                                      // capital is disputed: left out of the game
const NAMES = { // display|other names people use
  US: "United States|USA|US|America|United States of America", GB: "United Kingdom|UK|Britain|Great Britain", CI: "Côte d'Ivoire|Ivory Coast|Cote dIvoire",
  CD: "DR Congo|Democratic Republic of the Congo|DRC|Congo Kinshasa", CG: "Republic of the Congo|Congo|Congo Brazzaville", TL: "Timor-Leste|East Timor",
  TR: "Turkey|Türkiye|Turkiye", CZ: "Czechia|Czech Republic", MK: "North Macedonia|Macedonia", SZ: "Eswatini|Swaziland", CV: "Cabo Verde|Cape Verde",
  MM: "Myanmar|Burma", AE: "United Arab Emirates|UAE|Emirates", NL: "Netherlands|Holland", GM: "The Gambia|Gambia", BS: "The Bahamas|Bahamas",
  KR: "South Korea|Korea Republic", KP: "North Korea", FM: "Micronesia|Federated States of Micronesia", ST: "São Tomé and Príncipe|Sao Tome",
  KN: "Saint Kitts and Nevis|St Kitts", LC: "Saint Lucia|St Lucia", VC: "Saint Vincent and the Grenadines|St Vincent", BA: "Bosnia and Herzegovina|Bosnia",
  TT: "Trinidad and Tobago|Trinidad", AG: "Antigua and Barbuda|Antigua", CF: "Central African Republic|CAR", VN: "Vietnam|Viet Nam", LA: "Laos|Lao",
};
const CAPITALS = { // display|also accepted ; note shown when the answer is revealed
  ZA: ["Pretoria|Cape Town|Bloemfontein|Tshwane", "South Africa has 3 capitals: Pretoria (government), Cape Town (parliament) and Bloemfontein (courts). Any of them counts!"],
  BO: ["Sucre|La Paz", "Sucre is the official capital; the government sits in La Paz. Both count."],
  LK: ["Sri Jayawardenepura Kotte|Kotte|Colombo", "The official capital is Sri Jayawardenepura Kotte; Colombo is the biggest city and business capital. Both count."],
  SZ: ["Mbabane|Lobamba", "Mbabane is the seat of government; Lobamba is the royal and parliamentary capital. Both count."],
  CI: ["Yamoussoukro", "Not Abidjan! Abidjan is the biggest city, but Yamoussoukro has been the capital since 1983."],
  BJ: ["Porto-Novo|Porto Novo", "Porto-Novo is the official capital, though the government mostly works from Cotonou."],
  TZ: ["Dodoma", "Dodoma is the capital; Dar es Salaam is the biggest city and the old capital."],
  NG: ["Abuja", "Abuja took over from Lagos as the capital in December 1991."],
  AU: ["Canberra", "Not Sydney! Canberra was built specially as a compromise between Sydney and Melbourne."],
  CA: ["Ottawa", "Not Toronto! Ottawa sits on the border of Ontario and Quebec."], TR: ["Ankara", "Not Istanbul! Ankara has been the capital since 1923."],
  NL: ["Amsterdam", "Amsterdam is the capital, but the government and parliament are in The Hague."], CM: ["Yaoundé|Yaounde", "Douala is bigger, but Yaoundé is the capital."],
  BR: ["Brasília|Brasilia", "Not Rio! Brasília was built in the 1950s to be the capital."], MA: ["Rabat", "Not Casablanca! Rabat is the capital."],
  BI: ["Gitega", "Gitega replaced Bujumbura as the capital in 2019."], MY: ["Kuala Lumpur|KL", "Kuala Lumpur is the capital; many government offices are in Putrajaya."],
  KZ: ["Astana|Nur-Sultan", "Astana was called Nur-Sultan from 2019 to 2022."], MM: ["Naypyidaw|Nay Pyi Taw|Naypyitaw", "Naypyidaw replaced Yangon (Rangoon) as capital in 2005."],
  US: ["Washington, D.C.|Washington|Washington DC|DC", "Not New York! Washington, D.C. is not in any of the 50 states."], CH: ["Bern|Berne", "Bern is the 'federal city'. Not Zurich or Geneva!"],
  MN: ["Ulaanbaatar|Ulan Bator"], UA: ["Kyiv|Kiev"], SM: ["San Marino|City of San Marino"], AG: ["St. John's|Saint John's|St Johns"], GD: ["St. George's|Saint George's|St Georges"],
  PK: ["Islamabad", "Not Karachi! Islamabad was built as the capital in the 1960s."], IN: ["New Delhi|Delhi"], NZ: ["Wellington", "Not Auckland! Auckland is the biggest city."],
};
const TIER1 = ("NG GH SN CI CM BJ TG LR SL GM KE ZA EG ET MA DZ TN LY UG TZ RW ZW ZM AO CD MZ BW NA SD SO NE ML BF GN " +
  "GB FR DE IT ES PT NL BE CH AT IE GR PL SE NO DK FI RU UA TR CN JP IN PK SA AE QA IR IQ KR KP ID MY SG PH TH VN BD AF LK " +
  "US CA MX BR AR CO CL PE VE JM CU AU NZ FJ PG").split(" ");
const s = (str) => str.trim().split(/\s*;\s*/).filter(Boolean);
const DIV = {
  NG: ["states", s("Abia;Adamawa;Akwa Ibom|Akwa-Ibom;Anambra;Bauchi;Bayelsa;Benue;Borno;Cross River;Delta;Ebonyi;Edo;Ekiti;Enugu;Gombe;Imo;Jigawa;Kaduna;Kano;Katsina;Kebbi;Kogi;Kwara;Lagos;Nasarawa|Nassarawa;Niger;Ogun;Ondo;Osun;Oyo;Plateau;Rivers;Sokoto;Taraba;Yobe;Zamfara;FCT Abuja|FCT|Abuja|Federal Capital Territory"), "36 states plus the FCT (Abuja)"],
  GH: ["regions", s("Ahafo;Ashanti;Bono|Brong;Bono East;Central;Eastern;Greater Accra|Accra;North East|Northeast;Northern;Oti;Savannah;Upper East;Upper West;Volta;Western;Western North")],
  KE: ["counties", s("Baringo;Bomet;Bungoma;Busia;Elgeyo-Marakwet|Elgeyo Marakwet;Embu;Garissa;Homa Bay;Isiolo;Kajiado;Kakamega;Kericho;Kiambu;Kilifi;Kirinyaga;Kisii;Kisumu;Kitui;Kwale;Laikipia;Lamu;Machakos;Makueni;Mandera;Marsabit;Meru;Migori;Mombasa;Murang'a|Muranga;Nairobi|Nairobi City;Nakuru;Nandi;Narok;Nyamira;Nyandarua;Nyeri;Samburu;Siaya;Taita-Taveta|Taita Taveta;Tana River;Tharaka-Nithi|Tharaka Nithi;Trans-Nzoia|Trans Nzoia;Turkana;Uasin Gishu;Vihiga;Wajir;West Pokot")],
  ZA: ["provinces", s("Eastern Cape;Free State;Gauteng;KwaZulu-Natal|KZN|Kwazulu Natal|Natal;Limpopo;Mpumalanga;Northern Cape;North West|Northwest;Western Cape")],
  CM: ["regions", s("Adamawa|Adamaoua;Centre|Center;East|Est;Far North|Extreme North|Extrême-Nord;Littoral;North|Nord;Northwest|North West|Nord-Ouest;South|Sud;Southwest|South West|Sud-Ouest;West|Ouest")],
  SN: ["regions", s("Dakar;Diourbel;Fatick;Kaffrine;Kaolack;Kédougou;Kolda;Louga;Matam;Saint-Louis|St Louis;Sédhiou;Tambacounda;Thiès|Thies;Ziguinchor")],
  LR: ["counties", s("Bomi;Bong;Gbarpolu;Grand Bassa;Grand Cape Mount;Grand Gedeh;Grand Kru;Lofa;Margibi;Maryland;Montserrado;Nimba;River Cess|Rivercess;River Gee;Sinoe")],
  SL: ["provinces", s("Eastern;Northern;North West|Northwest|North Western;Southern;Western Area|Western"), "4 provinces plus the Western Area (Freetown)"],
  BJ: ["departments", s("Alibori;Atakora|Atacora;Atlantique|Atlantic;Borgou;Collines;Couffo|Kouffo;Donga;Littoral;Mono;Ouémé|Oueme;Plateau;Zou")],
  TG: ["regions", s("Centrale|Central|Centre;Kara;Maritime;Plateaux|Plateau;Savanes|Savannes|Savannah")],
  NE: ["regions", s("Agadez;Diffa;Dosso;Maradi;Niamey;Tahoua;Tillabéri|Tillaberi;Zinder")],
  CD: ["provinces", s("Bas-Uélé|Bas Uele;Équateur|Equateur;Haut-Katanga|Haut Katanga;Haut-Lomami|Haut Lomami;Haut-Uélé|Haut Uele;Ituri;Kasaï|Kasai;Kasaï-Central|Kasai Central;Kasaï-Oriental|Kasai Oriental;Kinshasa;Kongo Central|Bas-Congo;Kwango;Kwilu;Lomami;Lualaba;Mai-Ndombe|Mai Ndombe;Maniema;Mongala;North Kivu|Nord-Kivu;Nord-Ubangi|North Ubangi;Sankuru;South Kivu|Sud-Kivu;Sud-Ubangi|South Ubangi;Tanganyika;Tshopo;Tshuapa")],
  EG: ["governorates", s("Alexandria;Aswan;Asyut|Assiut;Beheira;Beni Suef;Cairo;Dakahlia;Damietta;Faiyum|Fayoum;Gharbia;Giza;Ismailia;Kafr El Sheikh;Luxor;Matrouh;Minya;Monufia|Menoufia;New Valley;North Sinai;Port Said;Qalyubia;Qena;Red Sea;Sharqia;Sohag;South Sinai;Suez")],
  RW: ["provinces", s("Kigali|Kigali City;Eastern;Northern;Southern;Western"), "4 provinces plus the City of Kigali"],
  ZM: ["provinces", s("Central;Copperbelt;Eastern;Luapula;Lusaka;Muchinga;Northern;North-Western|North Western|Northwestern;Southern;Western")],
  ZW: ["provinces", s("Bulawayo;Harare;Manicaland;Mashonaland Central;Mashonaland East;Mashonaland West;Masvingo;Matabeleland North;Matabeleland South;Midlands")],
  MZ: ["provinces", s("Cabo Delgado|Cape Delgado;Gaza;Inhambane;Manica;Maputo|Maputo Province;Maputo City;Nampula;Niassa;Sofala;Tete;Zambezia")],
  NA: ["regions", s("Erongo;Hardap;Karas|Kharas|ǁKaras;Kavango East;Kavango West;Khomas;Kunene;Ohangwena;Omaheke;Omusati;Oshana;Oshikoto;Otjozondjupa;Zambezi|Caprivi")],
  GB: ["countries", s("England;Scotland;Wales;Northern Ireland")],
  DE: ["states", s("Baden-Württemberg|Baden Wurttemberg;Bavaria|Bayern;Berlin;Brandenburg;Bremen;Hamburg;Hesse|Hessen;Lower Saxony|Niedersachsen;Mecklenburg-Vorpommern|Mecklenburg Western Pomerania;North Rhine-Westphalia|Nordrhein-Westfalen|NRW;Rhineland-Palatinate|Rheinland-Pfalz;Saarland;Saxony|Sachsen;Saxony-Anhalt|Sachsen-Anhalt;Schleswig-Holstein;Thuringia|Thüringen")],
  IT: ["regions", s("Abruzzo;Aosta Valley|Valle d'Aosta;Apulia|Puglia;Basilicata;Calabria;Campania;Emilia-Romagna;Friuli-Venezia Giulia|Friuli;Lazio;Liguria;Lombardy|Lombardia;Marche;Molise;Piedmont|Piemonte;Sardinia|Sardegna;Sicily|Sicilia;Trentino-Alto Adige|Trentino|South Tyrol;Tuscany|Toscana;Umbria;Veneto")],
  ES: ["regions", s("Andalusia|Andalucía;Aragon|Aragón;Asturias;Balearic Islands|Baleares|Illes Balears;Basque Country|País Vasco|Euskadi;Canary Islands|Canarias;Cantabria;Castile and León|Castilla y León;Castilla–La Mancha|Castile La Mancha|Castilla La Mancha;Catalonia|Cataluña|Catalunya;Extremadura;Galicia;La Rioja|Rioja;Madrid|Community of Madrid;Murcia;Navarre|Navarra;Valencia|Valencian Community|Comunidad Valenciana"), "17 autonomous communities"],
  FR: ["regions", s("Auvergne-Rhône-Alpes;Bourgogne-Franche-Comté|Burgundy-Franche-Comte;Brittany|Bretagne;Centre-Val de Loire;Corsica|Corse;Grand Est;Hauts-de-France;Île-de-France|Ile de France|Paris Region;Normandy|Normandie;Nouvelle-Aquitaine;Occitanie|Occitania;Pays de la Loire;Provence-Alpes-Côte d'Azur|PACA|Provence;Guadeloupe;Martinique;French Guiana|Guyane;Réunion|Reunion;Mayotte"), "13 in Europe plus 5 overseas"],
  NL: ["provinces", s("Drenthe;Flevoland;Friesland|Fryslân;Gelderland;Groningen;Limburg;North Brabant|Noord-Brabant;North Holland|Noord-Holland;Overijssel;South Holland|Zuid-Holland;Utrecht;Zeeland")],
  AT: ["states", s("Burgenland;Carinthia|Kärnten;Lower Austria|Niederösterreich;Salzburg;Styria|Steiermark;Tyrol|Tirol;Upper Austria|Oberösterreich;Vienna|Wien;Vorarlberg")],
  IE: ["counties", s("Carlow;Cavan;Clare;Cork;Donegal;Dublin;Galway;Kerry;Kildare;Kilkenny;Laois;Leitrim;Limerick;Longford;Louth;Mayo;Meath;Monaghan;Offaly;Roscommon;Sligo;Tipperary;Waterford;Westmeath;Wexford;Wicklow")],
  CH: ["cantons", s("Aargau;Appenzell Ausserrhoden;Appenzell Innerrhoden;Basel-Landschaft|Basel Land;Basel-Stadt|Basel City|Basel;Bern|Berne;Fribourg;Geneva|Genève;Glarus;Graubünden|Grisons;Jura;Lucerne|Luzern;Neuchâtel;Nidwalden;Obwalden;Schaffhausen;Schwyz;Solothurn;St. Gallen|Saint Gallen|Sankt Gallen;Thurgau;Ticino;Uri;Valais;Vaud;Zug;Zurich|Zürich")],
  US: ["states", s("Alabama;Alaska;Arizona;Arkansas;California;Colorado;Connecticut;Delaware;Florida;Georgia;Hawaii;Idaho;Illinois;Indiana;Iowa;Kansas;Kentucky;Louisiana;Maine;Maryland;Massachusetts;Michigan;Minnesota;Mississippi;Missouri;Montana;Nebraska;Nevada;New Hampshire;New Jersey;New Mexico;New York;North Carolina;North Dakota;Ohio;Oklahoma;Oregon;Pennsylvania;Rhode Island;South Carolina;South Dakota;Tennessee;Texas;Utah;Vermont;Virginia;Washington;West Virginia;Wisconsin;Wyoming")],
  CA: ["provinces & territories", s("Alberta;British Columbia;Manitoba;New Brunswick;Newfoundland and Labrador|Newfoundland;Nova Scotia;Ontario;Prince Edward Island|PEI;Quebec|Québec;Saskatchewan;Northwest Territories;Nunavut;Yukon"), "10 provinces and 3 territories"],
  MX: ["states", s("Aguascalientes;Baja California;Baja California Sur;Campeche;Chiapas;Chihuahua;Coahuila;Colima;Durango;Guanajuato;Guerrero;Hidalgo;Jalisco;State of Mexico|Estado de México|Mexico State;Michoacán|Michoacan;Morelos;Nayarit;Nuevo León|Nuevo Leon;Oaxaca;Puebla;Querétaro|Queretaro;Quintana Roo;San Luis Potosí;Sinaloa;Sonora;Tabasco;Tamaulipas;Tlaxcala;Veracruz;Yucatán|Yucatan;Zacatecas;Mexico City|Ciudad de México|CDMX"), "31 states plus Mexico City"],
  BR: ["states", s("Acre;Alagoas;Amapá|Amapa;Amazonas;Bahia;Ceará|Ceara;Espírito Santo|Espirito Santo;Goiás|Goias;Maranhão|Maranhao;Mato Grosso;Mato Grosso do Sul;Minas Gerais;Pará|Para;Paraíba|Paraiba;Paraná|Parana;Pernambuco;Piauí|Piaui;Rio de Janeiro;Rio Grande do Norte;Rio Grande do Sul;Rondônia|Rondonia;Roraima;Santa Catarina;São Paulo|Sao Paulo;Sergipe;Tocantins;Federal District|Distrito Federal|Brasília"), "26 states plus the Federal District"],
  AR: ["provinces", s("Buenos Aires;Catamarca;Chaco;Chubut;Córdoba|Cordoba;Corrientes;Entre Ríos|Entre Rios;Formosa;Jujuy;La Pampa;La Rioja;Mendoza;Misiones;Neuquén|Neuquen;Río Negro|Rio Negro;Salta;San Juan;San Luis;Santa Cruz;Santa Fe;Santiago del Estero;Tierra del Fuego;Tucumán|Tucuman;Buenos Aires City|Autonomous City of Buenos Aires|CABA|Capital Federal"), "23 provinces plus the City of Buenos Aires"],
  CO: ["departments", s("Amazonas;Antioquia;Arauca;Atlántico|Atlantico;Bolívar|Bolivar;Boyacá|Boyaca;Caldas;Caquetá|Caqueta;Casanare;Cauca;Cesar;Chocó|Choco;Córdoba|Cordoba;Cundinamarca;Guainía|Guainia;Guaviare;Huila;La Guajira|Guajira;Magdalena;Meta;Nariño|Narino;Norte de Santander;Putumayo;Quindío|Quindio;Risaralda;San Andrés|San Andres;Santander;Sucre;Tolima;Valle del Cauca|Valle;Vaupés|Vaupes;Vichada;Bogotá|Bogota"), "32 departments plus Bogotá"],
  CL: ["regions", s("Arica y Parinacota|Arica;Tarapacá|Tarapaca;Antofagasta;Atacama;Coquimbo;Valparaíso|Valparaiso;Santiago Metropolitan|Metropolitana|Santiago;O'Higgins|OHiggins;Maule;Ñuble|Nuble;Biobío|Bio Bio|Biobio;Araucanía|Araucania;Los Ríos|Los Rios;Los Lagos;Aysén|Aysen;Magallanes")],
  JM: ["parishes", s("Clarendon;Hanover;Kingston;Manchester;Portland;Saint Andrew;Saint Ann;Saint Catherine;Saint Elizabeth;Saint James;Saint Mary;Saint Thomas;Trelawny;Westmoreland")],
  CU: ["provinces", s("Pinar del Río|Pinar del Rio;Artemisa;Havana|La Habana;Mayabeque;Matanzas;Cienfuegos;Villa Clara;Sancti Spíritus|Sancti Spiritus;Ciego de Ávila|Ciego de Avila;Camagüey|Camaguey;Las Tunas;Holguín|Holguin;Granma;Santiago de Cuba;Guantánamo|Guantanamo;Isla de la Juventud|Isle of Youth"), "15 provinces plus the Isla de la Juventud"],
  EC: ["provinces", s("Azuay;Bolívar|Bolivar;Cañar|Canar;Carchi;Chimborazo;Cotopaxi;El Oro;Esmeraldas;Galápagos|Galapagos;Guayas;Imbabura;Loja;Los Ríos|Los Rios;Manabí|Manabi;Morona Santiago;Napo;Orellana;Pastaza;Pichincha;Santa Elena;Santo Domingo de los Tsáchilas|Santo Domingo;Sucumbíos|Sucumbios;Tungurahua;Zamora Chinchipe")],
  IN: ["states & union territories", s("Andhra Pradesh;Arunachal Pradesh;Assam;Bihar;Chhattisgarh;Goa;Gujarat;Haryana;Himachal Pradesh;Jharkhand;Karnataka;Kerala;Madhya Pradesh;Maharashtra;Manipur;Meghalaya;Mizoram;Nagaland;Odisha|Orissa;Punjab;Rajasthan;Sikkim;Tamil Nadu;Telangana;Tripura;Uttar Pradesh;Uttarakhand;West Bengal;Andaman and Nicobar Islands|Andaman;Chandigarh;Dadra and Nagar Haveli and Daman and Diu|Daman and Diu|Dadra and Nagar Haveli;Delhi|New Delhi;Jammu and Kashmir|Kashmir;Ladakh;Lakshadweep;Puducherry|Pondicherry"), "28 states and 8 union territories"],
  JP: ["prefectures", s("Aichi;Akita;Aomori;Chiba;Ehime;Fukui;Fukuoka;Fukushima;Gifu;Gunma;Hiroshima;Hokkaido;Hyogo;Ibaraki;Ishikawa;Iwate;Kagawa;Kagoshima;Kanagawa;Kochi;Kumamoto;Kyoto;Mie;Miyagi;Miyazaki;Nagano;Nagasaki;Nara;Niigata;Oita;Okayama;Okinawa;Osaka;Saga;Saitama;Shiga;Shimane;Shizuoka;Tochigi;Tokushima;Tokyo;Tottori;Toyama;Wakayama;Yamagata;Yamaguchi;Yamanashi")],
  MY: ["states & territories", s("Johor;Kedah;Kelantan;Malacca|Melaka;Negeri Sembilan;Pahang;Penang|Pulau Pinang;Perak;Perlis;Sabah;Sarawak;Selangor;Terengganu;Kuala Lumpur|KL;Labuan;Putrajaya"), "13 states and 3 federal territories"],
  SA: ["regions", s("Riyadh;Makkah|Mecca|Makkah al Mukarramah;Madinah|Medina;Eastern Province|Eastern|Ash Sharqiyah;Asir;Tabuk;Hail|Ha'il;Northern Borders;Jazan|Jizan;Najran;Al Bahah|Baha;Al Jawf|Jouf;Al Qassim|Qassim")],
  AE: ["emirates", s("Abu Dhabi;Dubai;Sharjah;Ajman;Umm Al Quwain;Ras Al Khaimah;Fujairah")],
  TR: ["provinces", s("Adana;Adıyaman|Adiyaman;Afyonkarahisar|Afyon;Ağrı|Agri;Aksaray;Amasya;Ankara;Antalya;Ardahan;Artvin;Aydın|Aydin;Balıkesir|Balikesir;Bartın|Bartin;Batman;Bayburt;Bilecik;Bingöl|Bingol;Bitlis;Bolu;Burdur;Bursa;Çanakkale|Canakkale;Çankırı|Cankiri;Çorum|Corum;Denizli;Diyarbakır|Diyarbakir;Düzce|Duzce;Edirne;Elazığ|Elazig;Erzincan;Erzurum;Eskişehir|Eskisehir;Gaziantep;Giresun;Gümüşhane|Gumushane;Hakkâri|Hakkari;Hatay;Iğdır|Igdir;Isparta;Istanbul;İzmir|Izmir;Kahramanmaraş|Kahramanmaras|Maras;Karabük|Karabuk;Karaman;Kars;Kastamonu;Kayseri;Kilis;Kırıkkale|Kirikkale;Kırklareli|Kirklareli;Kırşehir|Kirsehir;Kocaeli;Konya;Kütahya|Kutahya;Malatya;Manisa;Mardin;Mersin;Muğla|Mugla;Muş|Mus;Nevşehir|Nevsehir;Niğde|Nigde;Ordu;Osmaniye;Rize;Sakarya;Samsun;Şanlıurfa|Sanliurfa|Urfa;Siirt;Sinop;Şırnak|Sirnak;Sivas;Tekirdağ|Tekirdag;Tokat;Trabzon;Tunceli;Uşak|Usak;Van;Yalova;Yozgat;Zonguldak")],
  AU: ["states & territories", s("New South Wales|NSW;Queensland;South Australia;Tasmania;Victoria;Western Australia|WA;Australian Capital Territory|ACT;Northern Territory|NT"), "6 states and 2 territories"],
  NZ: ["regions", s("Northland;Auckland;Waikato;Bay of Plenty;Gisborne;Hawke's Bay|Hawkes Bay;Taranaki;Manawatū-Whanganui|Manawatu-Wanganui|Manawatu;Wellington;Tasman;Nelson;Marlborough;West Coast;Canterbury;Otago;Southland")],
};
const COUNTS = { NG: 37, GH: 16, KE: 47, ZA: 9, CM: 10, SN: 14, LR: 15, SL: 5, BJ: 12, TG: 5, NE: 8, CD: 26, EG: 27, RW: 5, ZM: 10, ZW: 10, MZ: 11, NA: 14, GB: 4, DE: 16, IT: 20, ES: 17, FR: 18, NL: 12, AT: 9, IE: 26, CH: 26, US: 50, CA: 13, MX: 32, BR: 27, AR: 24, CO: 33, CL: 16, JM: 14, CU: 16, EC: 24, IN: 36, JP: 47, MY: 16, SA: 13, AE: 7, TR: 81, AU: 8, NZ: 16 };
for (const [k, [, list]] of Object.entries(DIV)) if (list.length !== COUNTS[k]) throw new Error(`${k}: ${list.length} listed, expected ${COUNTS[k]}`);

const codes = Object.keys(C).filter((k) => !NOT_UN.includes(k));
if (codes.length !== 193) throw new Error("expected 193 UN members, got " + codes.length);
const continents = CONT.map(([code, name]) => ({ code, name, countries: [] }));
for (const k of codes.sort((a, b) => C[a].name.localeCompare(C[b].name))) {
  const c = C[k], cont = MOVE[k] || c.continent, cap = CAPITALS[k];
  const o = { code: k, name: NAMES[k] || c.name, capital: cap ? cap[0] : c.capital };
  if (cap && cap[1]) o.note = cap[1];
  if (ALSO[k]) o.alsoIn = ALSO[k];
  o.tier = TIER1.includes(k) ? 1 : 2;
  if (SKIP.includes(k)) o.skip = true;
  if (DIV[k]) o.divisions = { label: DIV[k][0], ...(DIV[k][2] ? { about: DIV[k][2] } : {}), list: DIV[k][1] };
  continents.find((x) => x.code === cont).countries.push(o);
}
const lines = continents.map((ct) => `  { code: ${JSON.stringify(ct.code)}, name: ${JSON.stringify(ct.name)}, countries: [\n${ct.countries.map((c) => "    " + JSON.stringify(c)).join(",\n")}\n  ] }`);
fs.writeFileSync(path.join(__dirname, "..", "js", "geo.js"), `// Naija Games Night — world geography: continents → countries → capital → states / regions.
// Built by tools/build-geo.js (countries & capitals from the MIT-licensed "countries-list" package, UN members only;
// states/regions written out by hand). Edit freely: "A|B" means show A, also accept B as an answer.
// tier 1 = well-known countries (used for "Well-known only"). skip = left out of the game.
window.GEO = { continents: [
${lines.join(",\n")}
] };
`);
console.log("countries", codes.length, "with states/regions", Object.keys(DIV).length, continents.map((c) => c.code + ":" + c.countries.length).join(" "));
