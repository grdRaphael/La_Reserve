-- L'état du jeu n'a qu'une ligne : on la crée une fois pour toutes.
INSERT OR IGNORE INTO `game_state` (`id`, `tokens`) VALUES (1, 0);
