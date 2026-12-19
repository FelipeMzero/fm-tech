// Catálogo oficial de IDs da API WManage / WWPanel (Source of Truth)

export interface PlanOption {
  id: number;
  name: string;
}

export interface AddonOption {
  id: number;
  name: string;
}

export interface P2PPackageOption {
  id: string; // MongoDB ObjectId (24 hex chars)
  name: string;
  region: string;
}

export interface IPTVPackageOption {
  id: number;
  name: string;
  region: string;
}

export const ENUM_PLANS: PlanOption[] = [
  { id: 2, name: 'Essencial 2 IPTV + 1 P2P' },
  { id: 5, name: 'Premium 1 IPTV + 2 Nexus' },
  { id: 10, name: 'Whot' },
  { id: 11, name: 'Ultra 1 Krator+' },
];

export const ENUM_ADDONS: AddonOption[] = [
  { id: 7, name: 'Nexus' },
  { id: 8, name: 'IPTV e P2P' },
  { id: 9, name: 'Whot' },
  { id: 12, name: 'Krator' },
];

export const ENUM_P2P_PACKAGES: P2PPackageOption[] = [
  // Brasil
  { id: '64399dca5ea59e8a1de2b083', name: '1. Brasil', region: 'Brasil' },
  { id: '646d1492db22a7b1bc518941', name: '2. Brasil (+18)', region: 'Brasil' },
  // Portugal
  { id: '64399ddfc8f60489be2e8fc5', name: '3. Portugal', region: 'Portugal' },
  { id: '646d14bc06e850b151d4675e', name: '4. Portugal (+18)', region: 'Portugal' },
  // Brasil + Portugal
  { id: '69d5f7fdfd4fa0024094975', name: '5. Brasil + Portugal', region: 'Brasil + Portugal' },
  // Uruguai
  { id: '64399df0871a4e89f97b8d81', name: '6. Uruguai', region: 'Uruguai' },
  { id: '646d14d85c2df2b15f760cd0', name: '7. Uruguai (+18)', region: 'Uruguai' },
  // República Dominicana
  { id: '64399dfde006f08959c23d8b', name: '8. República Dominicana', region: 'República Dominicana' },
  { id: '646d1539621370b23498049d', name: '9. República Dominicana (+18)', region: 'República Dominicana' },
  // Argentina
  { id: '646d2b7b15c9b7b11598baef', name: '10. Argentina', region: 'Argentina' },
  { id: '646d1561529e92b20a646458', name: '11. Argentina (+18)', region: 'Argentina' },
  // Venezuela
  { id: '6462a77d75d585b1541c8bdf', name: '12. Venezuela', region: 'Venezuela' },
  { id: '646d1551200bf0b16dba50d3', name: '13. Venezuela (+18)', region: 'Venezuela' },
  // Colômbia
  { id: '646d2e2d9f6176b1d5674101', name: '14. Colômbia', region: 'Colômbia' },
  { id: '64810270c89ed6a620de78fe', name: '15. Colômbia (+18)', region: 'Colômbia' },
  // Paraguai
  { id: '6480cee6556b165b7f3f7670', name: '16. Paraguai', region: 'Paraguai' },
  { id: '6480e279c03bd7a57debca30', name: '17. Paraguai (+18)', region: 'Paraguai' },
  // Peru
  { id: '647fc3ce3537090f240bc36b', name: '18. Peru', region: 'Peru' },
  { id: '6480dd39aad4065c2030c726', name: '19. Peru (+18)', region: 'Peru' },
  // México
  { id: '646d2e0615c9b7b11598baf0', name: '20. México', region: 'México' },
  { id: '648102b26e5c04a5b4bdae06', name: '21. México (+18)', region: 'México' },
  // Espanha
  { id: '646d2dd8c89a82b2081d51fe', name: '22. Espanha', region: 'Espanha' },
  { id: '648102cc21c828a59049927b', name: '23. Espanha (+18)', region: 'Espanha' },
  // Estados Unidos
  { id: '646d2ce9d6c8ecb174517ec6', name: '24. Estados Unidos', region: 'Estados Unidos' },
  { id: '646d156d200bf0b16dba50d4', name: '25. Estados Unidos (+18)', region: 'Estados Unidos' },
  // Pacotes Especiais
  { id: '667a0f479ab1ca5452bf15ad', name: '26. Pacote Completo', region: 'Especiais' },
  { id: '5da17892133a1d61888029aa', name: '27. Pacote Completo (+18)', region: 'Especiais' },
  { id: '64681d659455040ee6ff4c52', name: '28. Câmeras (Play Store)', region: 'Especiais' },
  { id: '64b9ce3689aaac1f86acb99b', name: '29. Vazio', region: 'Especiais' },
];

export const ENUM_IPTV_PACKAGES: IPTVPackageOption[] = [
  // Brasil
  { id: 30, name: '1. Brasil', region: 'Brasil' },
  { id: 70, name: '2. Brasil (+18)', region: 'Brasil' },
  { id: 101, name: '101. Brasil s/ 4K', region: 'Brasil' },
  { id: 102, name: '102. Brasil s/ 4K (+18)', region: 'Brasil' },
  { id: 104, name: '103. Brasil s/ Cinema', region: 'Brasil' },
  { id: 105, name: '104. Brasil s/ Cinema (+18)', region: 'Brasil' },
  { id: 108, name: '996. Brasil (s/ jogos e s/ adultos)', region: 'Brasil' },
  { id: 97, name: '29. Brasil + Canais Inter', region: 'Brasil' },
  { id: 96, name: '30. Brasil + Canais Inter (+18)', region: 'Brasil' },
  // Portugal
  { id: 98, name: '33. Portugal', region: 'Portugal' },
  { id: 99, name: '34. Portugal (+18)', region: 'Portugal' },
  { id: 33, name: '3. Portugal + Brasil', region: 'Portugal' },
  { id: 84, name: '4. Portugal + Brasil (+18)', region: 'Portugal' },
  // Uruguai
  { id: 48, name: '5. Uruguai', region: 'Uruguai' },
  { id: 73, name: '6. Uruguai (+18)', region: 'Uruguai' },
  // República Dominicana
  { id: 36, name: '7. República Dominicana', region: 'República Dominicana' },
  { id: 78, name: '8. República Dominicana (+18)', region: 'República Dominicana' },
  // Argentina
  { id: 42, name: '9. Argentina', region: 'Argentina' },
  { id: 79, name: '10. Argentina (+18)', region: 'Argentina' },
  // Venezuela
  { id: 53, name: '11. Venezuela', region: 'Venezuela' },
  { id: 75, name: '12. Venezuela (+18)', region: 'Venezuela' },
  // Colômbia
  { id: 56, name: '13. Colômbia', region: 'Colômbia' },
  { id: 81, name: '14. Colômbia (+18)', region: 'Colômbia' },
  // Bolívia
  { id: 106, name: '15. Bolivia', region: 'Bolívia' },
  { id: 107, name: '16. Bolivia (+18)', region: 'Bolívia' },
  // Paraguai
  { id: 47, name: '17. Paraguai', region: 'Paraguai' },
  { id: 77, name: '18. Paraguai (+18)', region: 'Paraguai' },
  // Peru
  { id: 92, name: '19. Peru', region: 'Peru' },
  { id: 93, name: '20. Peru (+18)', region: 'Peru' },
  // México
  { id: 41, name: '21. México', region: 'México' },
  { id: 76, name: '22. México (+18)', region: 'México' },
  // Espanha
  { id: 62, name: '23. Espanha', region: 'Espanha' },
  { id: 80, name: '24. Espanha (+18)', region: 'Espanha' },
  // Estados Unidos
  { id: 65, name: '25. Estados Unidos', region: 'Estados Unidos' },
  { id: 83, name: '26. Estados Unidos (+18)', region: 'Estados Unidos' },
  // Cuba
  { id: 87, name: '27. Cuba', region: 'Cuba' },
  { id: 94, name: '28. Cuba (+18)', region: 'Cuba' },
  // Regionais
  { id: 68, name: '31. Latinos', region: 'Regionais' },
  { id: 74, name: '32. Latinos (+18)', region: 'Regionais' },
  { id: 109, name: 'Internacional - Reestream', region: 'Regionais' },
  // Especiais
  { id: 69, name: '99. Completo', region: 'Especiais' },
  { id: 95, name: '100. Completo (+18)', region: 'Especiais' },
  { id: 111, name: '1001. Lite', region: 'Especiais' },
  { id: 71, name: '999. Câmeras (Play Store)', region: 'Especiais' },
  { id: 103, name: '1000. Sem Conteúdo', region: 'Especiais' },
];

export const ENUM_KRATOR_PACKAGES = [{ id: '1', name: 'Pacote Completo' }];
export const ENUM_NEXUS_PACKAGES = [{ id: 1, name: 'Pacote Completo' }];
