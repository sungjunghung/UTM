export interface Airport {
  code: string
  name: string
  coord: [number, number]
}

export const AIRPORTS: Airport[] = [
  { code: 'RCTP', name: '桃園', coord: [121.2328, 25.0777] },
  { code: 'RCSS', name: '松山', coord: [121.5525, 25.0694] },
  { code: 'RCPO', name: '新竹', coord: [120.9394, 24.818] },
  { code: 'RCMQ', name: '臺中', coord: [120.621, 24.2646] },
  { code: 'RCKU', name: '嘉義', coord: [120.393, 23.4618] },
  { code: 'RCNN', name: '臺南', coord: [120.2057, 22.9504] },
  { code: 'RCKH', name: '高雄', coord: [120.35, 22.5771] },
  { code: 'RCYU', name: '花蓮', coord: [121.6178, 24.0231] },
  { code: 'RCFN', name: '臺東', coord: [121.1018, 22.755] },
  { code: 'RCQC', name: '澎湖', coord: [119.6283, 23.5687] },
  { code: 'RCBS', name: '金門', coord: [118.3592, 24.4279] },
]

export const NM = 1852
export const RINGS_NM = [5, 10, 20]
export const TOWER_RANGE_NM = 30
