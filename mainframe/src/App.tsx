import Hero from './components/Hero'
import Navbar from './components/Navbar'
import FeltCharacter from './components/FeltCharacter'

export default function App() {
  return (
    <main className="relative min-h-screen bg-black">
      <FeltCharacter />
      <Navbar />
      <Hero />
    </main>
  )
}
