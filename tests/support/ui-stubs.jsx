// Test doubles for the imports of RigidTileCalculator.jsx that this repository does not contain:
// the "@/components/ui/*" kit, framer-motion, lucide-react and react-router-dom.
// They render plain HTML and hold no calculator logic, so the component's own state and
// handlers run unmodified. They are used by tests only.
import React from 'react';

const strip = ({ initial, animate, exit, transition, asChild, variant, ...rest }) => rest;

// @/components/ui/button
export const Button = (props) => (props.asChild ? <>{props.children}</> : <button {...strip(props)} />);
// @/components/ui/input
export const Input = (props) => <input {...props} />;
// @/components/ui/label
export const Label = (props) => <label {...props} />;
// @/components/ui/select : a native <select> that calls onValueChange(value)
export const Select = ({ onValueChange, value, children }) => (
  <select value={value} onChange={(e) => onValueChange(e.target.value)}>{children}</select>
);
export const SelectTrigger = () => null;
export const SelectValue = () => null;
export const SelectContent = ({ children }) => <>{children}</>;
export const SelectItem = ({ value, children }) => <option value={value}>{children}</option>;
// @/components/ui/card
export const Card = (props) => <div data-stub="card" {...strip(props)} />;
export const CardContent = (props) => <div {...strip(props)} />;
export const CardHeader = (props) => <div {...strip(props)} />;
export const CardTitle = (props) => <div data-stub="card-title" {...strip(props)} />;
export const CardFooter = (props) => <div data-stub="card-footer" {...strip(props)} />;
// @/components/ui/alert
export const Alert = (props) => <div role="alert" data-variant={props.variant} {...strip(props)} />;
export const AlertTitle = (props) => <div data-stub="alert-title" {...strip(props)} />;
export const AlertDescription = (props) => <div data-stub="alert-description" {...strip(props)} />;
// @/components/ui/tooltip : tooltip bodies are not rendered, so they stay out of the visible text
export const TooltipProvider = ({ children }) => <>{children}</>;
export const Tooltip = ({ children }) => <>{children}</>;
export const TooltipTrigger = ({ children }) => <>{children}</>;
export const TooltipContent = () => null;
// @/components/ui/switch
export const Switch = ({ id, checked, onCheckedChange }) => (
  <input type="checkbox" role="switch" id={id} checked={checked} onChange={(e) => onCheckedChange(e.target.checked)} />
);
// framer-motion
export const motion = { div: (props) => <div {...strip(props)} /> };
export const AnimatePresence = ({ children }) => <>{children}</>;
// react-router-dom
export const Link = ({ to, children, ...rest }) => <a href={to} {...rest}>{children}</a>;
// lucide-react : icons render nothing
const Icon = () => null;
export const AlertTriangle = Icon;
export const Calculator = Icon;
export const Wind = Icon;
export const HelpCircle = Icon;
export const RefreshCw = Icon;
export const CheckCircle = Icon;
export const XCircle = Icon;
export const FileText = Icon;
export const Settings2 = Icon;
