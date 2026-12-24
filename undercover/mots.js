/* Paires de mots d'Undercover, par thème : "mot A/mot B".
 * Pour en ajouter : une paire par ligne ou séparée par une virgule, puis relancer python3 outils/construire.py.
 * L'ordre n'a pas d'importance : le jeu tire au sort lequel des deux va aux civils. */
const THEMES_MOTS = [
  { id: "table", nom: "À table", mots: `
Croissant/Pain au chocolat, Crêpe/Gaufre, Raclette/Fondue, Pizza/Quiche, Burger/Kebab, Sushi/Maki, Ketchup/Mayonnaise,
Café/Thé, Bière/Cidre, Vin rouge/Vin blanc, Champagne/Prosecco, Coca/Pepsi, Limonade/Eau gazeuse, Nutella/Confiture,
Beurre/Margarine, Camembert/Brie, Comté/Emmental, Yaourt/Fromage blanc, Glace/Sorbet, Macaron/Meringue, Éclair/Religieuse,
Tiramisu/Cheesecake, Mousse au chocolat/Fondant au chocolat, Pomme/Poire, Orange/Clémentine, Citron/Pamplemousse,
Fraise/Framboise, Pêche/Abricot, Melon/Pastèque, Raisin/Cerise, Banane/Mangue, Tomate/Poivron, Courgette/Concombre,
Carotte/Navet, Ail/Oignon, Frites/Chips, Purée/Gratin dauphinois, Riz/Semoule, Spaghetti/Tagliatelles, Lasagnes/Cannellonis,
Jambon/Saucisson, Poulet/Dinde, Saumon/Truite, Crevette/Langoustine, Huître/Moule, Œuf au plat/Omelette, Baguette/Brioche,
Miel/Sirop d'érable, Sel/Sucre, Poivre/Piment, Moutarde/Wasabi, Bûche de Noël/Galette des rois, Foie gras/Caviar, Tacos/Burrito, Couscous/Tajine` },
  { id: "quotidien", nom: "Quotidien", mots: `
Douche/Bain, Savon/Shampoing, Brosse à dents/Fil dentaire, Peigne/Brosse à cheveux, Serviette/Peignoir, Canapé/Fauteuil,
Lit/Hamac, Oreiller/Coussin, Couette/Couverture, Lampe/Bougie, Four/Micro-ondes, Fourchette/Cuillère, Verre/Tasse,
Assiette/Bol, Poêle/Casserole, Réfrigérateur/Congélateur, Aspirateur/Balai, Lave-linge/Lave-vaisselle, Porte/Fenêtre,
Escalier/Ascenseur, Clé/Cadenas, Montre/Réveil, Lunettes/Lentilles, Chapeau/Casquette, Écharpe/Cravate, Gants/Moufles,
Baskets/Chaussons, Tongs/Sandales, Jean/Jogging, Jupe/Robe, Pull/Sweat, Manteau/Veste, Sac à dos/Valise, Portefeuille/Porte-monnaie,
Parapluie/Parasol, Collier/Bracelet, Rouge à lèvres/Vernis à ongles, Parfum/Déodorant, Barbe/Moustache, Tatouage/Piercing,
Stylo/Crayon, Cahier/Agenda, Ciseaux/Cutter, Colle/Scotch, Marteau/Tournevis, Clou/Vis, Miroir/Photo, Mouchoir/Papier toilette,
Sieste/Grasse matinée, Poubelle/Compost, Livre/Magazine, Lettre/Carte postale` },
  { id: "lieux", nom: "Lieux et voyages", mots: `
Plage/Piscine, Mer/Océan, Lac/Rivière, Montagne/Colline, Forêt/Jungle, Désert/Savane, Île/Presqu'île, Grotte/Tunnel,
Hôtel/Auberge de jeunesse, Camping/Caravane, Château/Palais, Église/Cathédrale, Musée/Galerie d'art, Cinéma/Théâtre,
Bar/Boîte de nuit, Restaurant/Cantine, Boulangerie/Pâtisserie, Supermarché/Marché, Hôpital/Pharmacie, Zoo/Aquarium,
Parc d'attractions/Fête foraine, Gare/Aéroport, Métro/Tramway, Train/Bus, Avion/Hélicoptère, Bateau/Sous-marin, Vélo/Trottinette,
Moto/Scooter, Voiture/Camion, Taxi/Uber, Autoroute/Périphérique, Pont/Viaduc, Paris/Londres, Lyon/Marseille, New York/Los Angeles,
Rome/Venise, Espagne/Portugal, Suisse/Belgique, Japon/Chine, Norvège/Suède, Canada/États-Unis, Maroc/Tunisie, Bretagne/Normandie,
Corse/Sardaigne, Tour Eiffel/Arc de Triomphe, Pyramide/Temple grec, Passeport/Carte d'identité, Boussole/GPS, Igloo/Tipi, Ferme/Jardin` },
  { id: "nature", nom: "Animaux et nature", mots: `
Chien/Loup, Chat/Tigre, Lion/Guépard, Cheval/Âne, Zèbre/Girafe, Vache/Taureau, Mouton/Chèvre, Cochon/Sanglier, Lapin/Lièvre,
Souris/Rat, Hamster/Cochon d'Inde, Écureuil/Marmotte, Ours/Panda, Singe/Gorille, Éléphant/Rhinocéros, Kangourou/Koala,
Crocodile/Lézard, Serpent/Ver de terre, Grenouille/Crapaud, Tortue/Escargot, Requin/Dauphin, Baleine/Orque, Pieuvre/Méduse, Crabe/Homard,
Aigle/Faucon, Pigeon/Mouette, Poule/Canard, Cygne/Oie, Hibou/Chouette, Perroquet/Toucan, Pingouin/Autruche, Abeille/Guêpe, Mouche/Moustique,
Papillon/Libellule, Araignée/Scorpion, Fourmi/Termite, Rose/Tulipe, Marguerite/Tournesol, Sapin/Palmier, Cactus/Ortie,
Soleil/Lune, Étoile/Planète, Pluie/Neige, Orage/Tempête, Brouillard/Nuage, Tornade/Tsunami, Volcan/Séisme, Diamant/Or, Automne/Hiver, Licorne/Dragon` },
  { id: "loisirs", nom: "Sports et loisirs", mots: `
Football/Rugby, Tennis/Badminton, Basket/Handball, Ping-pong/Squash, Ski/Snowboard, Surf/Planche à voile, Natation/Plongée,
Course à pied/Randonnée, Marathon/Triathlon, Boxe/Judo, Karaté/Escrime, Yoga/Pilates, Musculation/Crossfit, Escalade/Alpinisme,
Équitation/Polo, Golf/Mini-golf, Bowling/Pétanque, Billard/Fléchettes, Danse/Gymnastique, Patinage/Roller, Parachute/Parapente,
Échecs/Dames, Poker/Belote, Uno/Bataille, Monopoly/Risk, Scrabble/Mots croisés, Sudoku/Puzzle, Loup-garou/Cluedo, Lego/Playmobil,
Guitare/Violon, Piano/Synthétiseur, Batterie/Tambour, Flûte/Trompette, Chorale/Karaoké, Dessin/Peinture, Poterie/Sculpture,
Tricot/Couture, Jardinage/Bricolage, Pêche à la ligne/Chasse, Magie/Jonglage, Cache-cache/Chat perché, Escape game/Chasse au trésor,
Arbitre/Entraîneur, Médaille/Trophée, Coupe du monde/Jeux olympiques, Penalty/Coup franc` },
  { id: "culture", nom: "Culture pop", mots: `
Netflix/YouTube, Instagram/Snapchat, TikTok/Twitter, WhatsApp/Messenger, Spotify/Deezer, Apple/Samsung, Google/Wikipédia, PlayStation/Xbox,
McDonald's/Burger King, Nike/Adidas, Ikea/Leroy Merlin, Zara/H&M, Disneyland/Parc Astérix, Batman/Superman, Spider-Man/Iron Man,
Harry Potter/Le Seigneur des anneaux, Star Wars/Star Trek, Mario/Sonic, Zelda/Pokémon, Minecraft/Fortnite, Astérix/Tintin,
Les Simpson/Les Griffin, Shrek/Toy Story, La Reine des neiges/Raiponce, Cendrillon/Blanche-Neige, Dracula/Frankenstein, Vampire/Zombie,
Fantôme/Squelette, Sorcière/Fée, Pirate/Viking, Chevalier/Samouraï, Cow-boy/Shérif, Sherlock Holmes/James Bond, Père Noël/Saint Nicolas,
Titanic/Avatar, Matrix/Inception, Koh-Lanta/Fort Boyard, Top Chef/Le Meilleur Pâtissier, Rock/Métal, Rap/Slam, Jazz/Blues,
Concert/Festival, Film/Série, Podcast/Radio, Manga/Bande dessinée, Roman/Nouvelle, Louis XIV/Napoléon, Robot/Extraterrestre` },
  { id: "campus", nom: "Campus et études", mots: `
Partiel/Concours, Amphi/Salle de TD, Prépa/Fac, Stage/Alternance, Diplôme/Certificat, Professeur/Tuteur, Bibliothèque/Librairie,
Colocation/Résidence étudiante, Intégration/Gala, Bureau des élèves/Bureau des sports, Week-end d'inté/Voyage scolaire, Rattrapage/Redoublement,
Calculatrice/Ordinateur, Tableau blanc/Vidéoprojecteur, Exposé/Soutenance, Polycopié/Fiche de révision, Maths/Physique, Chimie/Cuisine,
Biologie/Médecine, Histoire/Géographie, Philosophie/Psychologie, Théorème/Hypothèse, Dérivée/Intégrale, Atome/Molécule, Python/Excel,
ChatGPT/Google Traduction, Wi-Fi/Bluetooth, Mot de passe/Code PIN, Ingénieur/Architecte, Avocat/Juge, Médecin/Infirmier, Pompier/Policier,
Entretien d'embauche/Rendez-vous amoureux, CV/Lettre de motivation, Réunion/Conférence, Salaire/Argent de poche, Grève/Vacances, Nuit blanche/Insomnie` },
  { id: "soiree", nom: "Soirée et vie sociale", mots: `
Anniversaire/Mariage, Noël/Nouvel An, Halloween/Carnaval, Apéro/Brunch, Pique-nique/Barbecue, Before/After, Gueule de bois/Mal de mer, Mojito/Margarita,
Vodka/Rhum, Whisky/Cognac, Shooter/Cocktail, DJ/Chanteur, Slow/Rock, Selfie/Photo de groupe, Bisou/Câlin, Crush/Ex, Tinder/Speed dating,
Premier baiser/Premier rendez-vous, Fiançailles/Demande en mariage, Lune de miel/Saint-Valentin, Meilleur ami/Colocataire, Voisin/Collègue,
Belle-mère/Grand-mère, Jumeaux/Cousins, Bébé/Chaton, Secret/Mensonge, Blague/Farce, Ragot/Rumeur, Jalousie/Envie, Honte/Timidité, Rire/Sourire,
Pleurer/Bouder, Rêve/Cauchemar, Chance/Destin, Cadeau/Surprise, Pari/Défi, Action ou vérité/Je n'ai jamais, Ronfler/Bâiller, Danser/Sauter, Chuchoter/Crier` },
].map((t) => ({ ...t, mots: t.mots.trim().split(/\s*,\s*/).map((p) => p.trim().split("/")) }));
