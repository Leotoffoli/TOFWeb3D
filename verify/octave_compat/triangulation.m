function TR = triangulation(F, V)
% Octave compatibility shim: plain struct with faces and vertices.
TR = struct('faces', F, 'vertices', V);
end
