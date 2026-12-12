import { render, screen } from '@testing-library/react'
import App from './App'

test('shows the Yams heading', () => {
  render(<App />)
  expect(screen.getByRole('heading', { name: 'Yams' })).toBeInTheDocument()
})
