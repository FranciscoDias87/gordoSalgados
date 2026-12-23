import Link from 'next/link';
import { ChefHat } from 'lucide-react'; // Trocando para um ícone mais "artesanal"
import { cn } from '@/lib/utils';

export function Logo({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn('flex items-center gap-2', className)}>
      <ChefHat className="h-7 w-7 shrink-0 text-primary sm:h-8 sm:w-8" />
      <span className="font-headline text-xl font-bold tracking-tighter sm:text-2xl">
        Gordo Salgados
      </span>
    </Link>
  );
}
