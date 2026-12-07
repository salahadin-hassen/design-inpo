import Hero from './components/Hero'
import Navbar from './components/Navbar'
import ScrubVideo from './components/ScrubVideo'

export default function App() {
  return (
    <main className="relative min-h-screen bg-black">
      <ScrubVideo />
      <Navbar />
      <Hero />
    </main>
  )
}
