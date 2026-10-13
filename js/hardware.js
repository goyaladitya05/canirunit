// vram in GB, bw = peak memory bandwidth in GB/s
const gpu = (group, id, name, vram, bw, extra) => ({ group, id, name, vram, bw, ...extra });

export const GPUS = [
  gpu('GeForce RTX 50', 'rtx5090', 'RTX 5090', 32, 1792),
  gpu('GeForce RTX 50', 'rtx5080', 'RTX 5080', 16, 960),
  gpu('GeForce RTX 50', 'rtx5070ti', 'RTX 5070 Ti', 16, 896),
  gpu('GeForce RTX 50', 'rtx5070', 'RTX 5070', 12, 672),
  gpu('GeForce RTX 50', 'rtx5060ti', 'RTX 5060 Ti 16GB', 16, 448),
  gpu('GeForce RTX 40', 'rtx4090', 'RTX 4090', 24, 1008),
  gpu('GeForce RTX 40', 'rtx4080', 'RTX 4080 / Super', 16, 717),
  gpu('GeForce RTX 40', 'rtx4070tis', 'RTX 4070 Ti Super', 16, 672),
  gpu('GeForce RTX 40', 'rtx4070', 'RTX 4070 / Ti / Super', 12, 504),
  gpu('GeForce RTX 40', 'rtx4060ti', 'RTX 4060 Ti 16GB', 16, 288),
  gpu('GeForce RTX 40', 'rtx4060', 'RTX 4060', 8, 272),
  gpu('GeForce RTX 30', 'rtx3090', 'RTX 3090 / Ti', 24, 936),
  gpu('GeForce RTX 30', 'rtx3080', 'RTX 3080 10GB', 10, 760),
  gpu('GeForce RTX 30', 'rtx3060', 'RTX 3060 12GB', 12, 360),
  gpu('AMD Radeon', 'rx9070xt', 'RX 9070 XT', 16, 640),
  gpu('AMD Radeon', 'rx7900xtx', 'RX 7900 XTX', 24, 960),
  gpu('AMD Radeon', 'rx7900xt', 'RX 7900 XT', 20, 800),
  gpu('AMD Radeon', 'rx7800xt', 'RX 7800 XT', 16, 624),
  gpu('Intel Arc', 'arcb580', 'Arc B580', 12, 456),
  gpu('Intel Arc', 'arca770', 'Arc A770 16GB', 16, 560),
  gpu('Workstation', 'rtxpro6000', 'RTX PRO 6000 Blackwell', 96, 1792),
  gpu('Workstation', 'rtx6000ada', 'RTX 6000 Ada', 48, 960),
  gpu('Workstation', 'a6000', 'RTX A6000', 48, 768),
  gpu('Workstation', 'rtx4000ada', 'RTX 4000 Ada', 20, 360),
  // GPU share of a 128 GB unified pool; no separate RAM to offload into
  gpu('Unified memory', 'dgxspark', 'DGX Spark 128GB', 120, 273, { unified: true }),
  gpu('Unified memory', 'strixhalo', 'Ryzen AI Max+ 395 128GB', 96, 256, { unified: true }),
  gpu('Datacenter', 'b200', 'B200', 180, 8000),
  gpu('Datacenter', 'h200', 'H200', 141, 4800),
  gpu('Datacenter', 'h100', 'H100 SXM', 80, 3350),
  gpu('Datacenter', 'a100_80', 'A100 80GB', 80, 2039),
  gpu('Datacenter', 'a100_40', 'A100 40GB', 40, 1555),
  gpu('Datacenter', 'l40s', 'L40S', 48, 864),
  gpu('Datacenter', 'a10g', 'A10G', 24, 600),
  gpu('Datacenter', 'l4', 'L4', 24, 300),
  gpu('Datacenter', 't4', 'T4', 16, 320),
];

export const RAM = [
  { id: 'ddr4-16', label: '16 GB DDR4', gb: 16, bw: 51 },
  { id: 'ddr4-32', label: '32 GB DDR4', gb: 32, bw: 51 },
  { id: 'ddr4-64', label: '64 GB DDR4', gb: 64, bw: 51 },
  { id: 'ddr5-16', label: '16 GB DDR5', gb: 16, bw: 90 },
  { id: 'ddr5-32', label: '32 GB DDR5', gb: 32, bw: 90 },
  { id: 'ddr5-64', label: '64 GB DDR5', gb: 64, bw: 90 },
  { id: 'ddr5-96', label: '96 GB DDR5', gb: 96, bw: 90 },
  { id: 'ddr5-128', label: '128 GB DDR5', gb: 128, bw: 90 },
  { id: 'lpddr5x-32', label: '32 GB LPDDR5X (laptop)', gb: 32, bw: 120 },
  { id: 'server-256', label: '256 GB DDR5, 8-channel server', gb: 256, bw: 307 },
  { id: 'server-768', label: '768 GB DDR5, 12-channel server', gb: 768, bw: 460 },
];

export const DEFAULT_RIG = { gpu: 'rtx4090', count: 1, ram: 'ddr5-32' };
