"use client"

import Image from "next/image"
import Link from "next/link"
import { useState, useEffect } from "react"
import { ThemeToggle } from "./ThemeToggle"
import { Button } from "@/components/ui/button"

export default function Header({ alwaysVisible = false }: { alwaysVisible?: boolean }) {
  const [isVisible, setIsVisible] = useState(true)
  const [lastScrollY, setLastScrollY] = useState(0)

  useEffect(() => {
    if (alwaysVisible) return

    const controlHeader = () => {
      const currentScrollY = window.scrollY

      // Show header when scrolling up, hide when scrolling down
      if (currentScrollY > lastScrollY && currentScrollY > 100) {
        setIsVisible(false)
      } else {
        setIsVisible(true)
      }

      setLastScrollY(currentScrollY)
    }

    window.addEventListener("scroll", controlHeader)

    return () => {
      window.removeEventListener("scroll", controlHeader)
    }
  }, [lastScrollY, alwaysVisible])

  return (
    <header
      className={`fixed top-0 left-0 z-50 flex w-full items-center justify-between border-b border-border bg-background/80 px-5 py-3 text-foreground shadow-sm backdrop-blur-md transition-transform duration-300 ease-in-out ${alwaysVisible || isVisible ? "translate-y-0" : "-translate-y-full"
        }`}
    >
      <div className="flex items-center gap-4 pl-3 md:pl-6">
        <Link
          href="https://www.aganitha.ai/"
          className="flex items-center rounded-full transition-colors bg-white px-3 py-1.5 shadow-sm ring-1 ring-border"
          aria-label="Go to Aganitha AI"
        >
          <Image src="/aganitha-logo.png" alt="Aganitha Logo" width={122} height={38} style={{ objectFit: "contain" }} priority />
        </Link>
        <span className="text-muted-foreground/30 text-xl font-light select-none" aria-hidden="true">|</span>
        <Link href="/" className="hover:opacity-80 transition-opacity">
          <h1 className="text-lg font-medium tracking-tight text-foreground md:text-[1.35rem]">SolviScope-Mixtures</h1>
        </Link>
      </div>
      <div className="flex items-center gap-4 pr-3 md:pr-6">
        <ThemeToggle />
        <Link 
          href="/project_summary.pdf" 
          target="_blank" 
          rel="noopener noreferrer"
        >
          <Button variant="outline" size="sm" className="font-semibold border-border hover:bg-muted transition-colors">
            About
          </Button>
        </Link>
      </div>
    </header>
  )
}
