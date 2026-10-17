// Same paper-and-ink palette as the web app and the lock-screen image.
export const colors = {
  desk: '#F1EEE6',
  paper: '#FBFAF7',
  line: '#E4DFD3',
  ink: '#1D2740',
  inkSoft: '#59627A',
  inkFaded: '#A2A7B3',
  overdue: '#C0392B',
  done: '#2E7D32',
  doneWash: '#2E7D3218',
  highlight: 'rgba(255, 214, 10, 0.42)',
};

export const fonts = {
  hand: 'Kalam',
  handBold: 'Kalam-Bold',
  type: 'CourierPrime',
  typeBold: 'CourierPrime-Bold',
};

export const card = {
  backgroundColor: colors.paper,
  borderRadius: 18,
  padding: 16,
  shadowColor: '#000',
  shadowOpacity: 0.05,
  shadowRadius: 3,
  shadowOffset: { width: 0, height: 1 },
  elevation: 1,
} as const;
